import { trans } from '@/locales/runtime'

import type { FontRequest } from './fonts'
import type {
  RichTextAlignment,
  RichTextBlock,
  RichTextDocument,
  RichTextInlineNode,
  TextContent,
} from './rich-text'

import { DesignerException } from '../errors'
import { ptToMm, ptToPx, PX_PER_MM } from '../units'
import { escapeHtml, styleToString } from './html'
import {
  isRichTextDocument,
  parseRichTextHtml,
  sanitizeRichTextHref,
} from './rich-text'
import { buildFontCss, measureTextWidth } from './text-layout'

export interface RichTextRunStyle {
  background: string
  color: string
  fontFamily: string
  fontSize: number
  fontStyle: string
  fontWeight: string
  strike: boolean
  underline: boolean
}

export interface RichTextLayoutOptions {
  align?: RichTextAlignment
  color: string
  fontFamily: string
  fontSize: number
  fontStyle?: string
  fontWeight?: string
  letterSpacing?: number
  lineHeight: number
  /** 可注入宿主测量；返回毫米宽度，不包含字间距。 */
  measure?: (text: string, style: RichTextRunStyle) => number
  width: number
}

export interface RichTextRun {
  href?: string
  style: RichTextRunStyle
  text: string
  width: number
  x: number
  y: number
}

export interface RichTextLine {
  height: number
  runs: RichTextRun[]
  y: number
}

export interface RichTextLayout {
  height: number
  letterSpacing: number
  lines: RichTextLine[]
  width: number
}

interface InlineToken {
  href?: string
  style: RichTextRunStyle
  text: string
}

interface Paragraph {
  align: RichTextAlignment
  indent: number
  marker?: string
  tokens: InlineToken[]
}

/** HTML 和 PDF 共用的确定性行布局。字体应由宿主在调用前准备好。 */
export function layoutTextContent(
  content: TextContent,
  options: RichTextLayoutOptions,
): RichTextLayout {
  validateOptions(options)
  const paragraphs = collectParagraphs(content, options)
  const lines: RichTextLine[] = []
  const letterSpacing = options.letterSpacing ?? 0
  const measure = options.measure ?? measureRun
  const wordSegmenter = new Intl.Segmenter(undefined, { granularity: 'word' })
  const graphemeSegmenter = new Intl.Segmenter(undefined, {
    granularity: 'grapheme',
  })
  let cursorY = 0

  for (const paragraph of paragraphs) {
    const available = Math.max(0.01, options.width - paragraph.indent)
    let runs: RichTextRun[] = []
    let used = 0
    let hasCharacter = false

    function finishLine(last: boolean): void {
      const baseSize = runs.length > 0 ? 0 : options.fontSize
      const largestSize = runs.reduce(
        (size, run) => Math.max(size, run.style.fontSize),
        baseSize,
      )
      const ascent = largestSize * 0.8 * ptToMm(1)
      const descent = largestSize * 0.2 * ptToMm(1)
      const height = (ascent + descent) * options.lineHeight
      const leading = (height - ascent - descent) / 2
      let offset = 0
      if (paragraph.align === 'center') {
        offset = Math.max(0, (available - used) / 2)
      } else if (paragraph.align === 'right') {
        offset = Math.max(0, available - used)
      }
      const spaces = runs.filter((run) => /^\s+$/u.test(run.text)).length
      const extraSpace =
        paragraph.align === 'justify' && !last && spaces > 0
          ? Math.max(0, (available - used) / spaces)
          : 0
      let distributed = 0
      for (const run of runs) {
        run.x += paragraph.indent + offset + distributed
        run.y = cursorY + leading + ascent - ptToMm(run.style.fontSize * 0.8)
        if (/^\s+$/u.test(run.text)) {
          distributed += extraSpace
          run.width += extraSpace
        }
      }
      const line: RichTextLine = { height, runs, y: cursorY }
      if (paragraph.marker && lines.length === paragraphStart) {
        const style = defaultStyle(options)
        line.runs.unshift({
          style,
          text: paragraph.marker,
          width: measure(paragraph.marker, style),
          x: Math.max(
            0,
            paragraph.indent -
              measure(paragraph.marker, style) -
              ptToMm(options.fontSize) * 0.2,
          ),
          y: cursorY + leading + ascent - ptToMm(options.fontSize * 0.8),
        })
      }
      lines.push(line)
      cursorY += height
      runs = []
      used = 0
      hasCharacter = false
    }

    const paragraphStart = lines.length
    for (const token of paragraph.tokens) {
      const segments = wordSegmenter.segment(
        token.text.replaceAll('\r\n', '\n').replaceAll('\r', '\n'),
      )
      for (const segment of segments) {
        for (const piece of segment.segment.split(/(\n)/u)) {
          if (piece === '\n') {
            finishLine(true)
            continue
          }
          if (!piece) {
            continue
          }
          const graphemes = [...graphemeSegmenter.segment(piece)].map(
            (entry) => entry.segment,
          )
          const pieceWidth =
            graphemes.reduce(
              (width, text) => width + measure(text, token.style),
              0,
            ) +
            ptToMm(letterSpacing) * Math.max(0, graphemes.length - 1)
          if (
            hasCharacter &&
            used + ptToMm(letterSpacing) + pieceWidth > available + 0.000001 &&
            pieceWidth <= available &&
            !/^\s+$/u.test(piece)
          ) {
            finishLine(false)
          }
          for (const grapheme of graphemes) {
            const spacing = hasCharacter ? ptToMm(letterSpacing) : 0
            const width = measure(grapheme, token.style)
            if (!Number.isFinite(width) || width < 0) {
              throw new Error('Invalid rich text measurement')
            }
            if (width > available + 0.000001) {
              throw new DesignerException(
                trans('core.richText.characterTooWide'),
                { code: 'rich-text.character-too-wide' },
              )
            }
            if (hasCharacter && used + spacing + width > available + 0.000001) {
              finishLine(false)
            }
            const gap = hasCharacter ? ptToMm(letterSpacing) : 0
            runs.push({
              href: token.href,
              style: token.style,
              text: grapheme,
              width,
              x: used + gap,
              y: 0,
            })
            used += gap + width
            hasCharacter = true
          }
        }
      }
    }
    finishLine(true)
  }
  return { height: cursorY, letterSpacing, lines, width: options.width }
}

/** 对已排好的行分片；每片高度独立提供，保留列表编号和行内样式。 */
export function paginateRichTextLayout(
  layout: RichTextLayout,
  getAvailableHeight: (index: number) => number,
): RichTextLayout[] {
  const chunks: RichTextLayout[] = []
  let lines: RichTextLine[] = []
  let height = 0
  let index = 0
  let capacity = getAvailableHeight(index)
  validateCapacity(capacity)
  for (const line of layout.lines) {
    if (
      line.height > capacity + 0.000001 ||
      height + line.height > capacity + 0.000001
    ) {
      chunks.push({ ...layout, height, lines })
      lines = []
      height = 0
      index += 1
      capacity = getAvailableHeight(index)
      validateCapacity(capacity)
      if (line.height > capacity + 0.000001) {
        throw new DesignerException(trans('core.richText.lineTooTall'), {
          code: 'rich-text.line-too-tall',
        })
      }
    }
    lines.push({
      ...line,
      runs: line.runs.map((run) => {
        return { ...run, y: run.y - line.y + height }
      }),
      y: height,
    })
    height += line.height
  }
  if (lines.length || chunks.length === 0) {
    chunks.push({ ...layout, height, lines })
  }
  return chunks
}

/** 输出显式定位的行片段，浏览器无需重新决定换行。 */
export function renderRichTextLayoutHtml(
  layout: RichTextLayout,
  pxPerMm = PX_PER_MM,
): string {
  if (!Number.isFinite(pxPerMm) || pxPerMm <= 0) {
    throw new Error('Invalid rich text pixel density')
  }
  const runs = layout.lines
    .flatMap((line) => line.runs)
    .map((run) => {
      const decorations = []
      if (run.style.underline) {
        decorations.push('underline')
      }
      if (run.style.strike) {
        decorations.push('line-through')
      }
      const style = styleToString({
        background: run.style.background,
        color: run.style.color,
        fontFamily: JSON.stringify(run.style.fontFamily),
        fontSize: `${(ptToPx(run.style.fontSize) * pxPerMm) / PX_PER_MM}px`,
        fontStyle: run.style.fontStyle,
        fontWeight: run.style.fontWeight,
        left: `${run.x * pxPerMm}px`,
        lineHeight: '1',
        position: 'absolute',
        textDecoration: decorations.join(' ') || 'none',
        top: `${run.y * pxPerMm}px`,
        whiteSpace: 'pre',
      })
      const text = escapeHtml(run.text)
      if (run.href) {
        return `<a href="${escapeHtml(run.href)}" style="${style}">${text}</a>`
      }
      return `<span style="${style}">${text}</span>`
    })
    .join('')
  return `<div class="rich-text__layout" style="position:relative;flex-shrink:0;width:${layout.width * pxPerMm}px;height:${layout.height * pxPerMm}px">${runs}</div>`
}

export function collectTextContentFonts(
  content: TextContent,
  options: RichTextLayoutOptions,
): FontRequest[] {
  validateOptions(options)
  return collectParagraphs(content, options).flatMap((paragraph) => {
    const tokens = [...paragraph.tokens]
    if (paragraph.marker) {
      tokens.push({ style: defaultStyle(options), text: paragraph.marker })
    }
    return tokens.map((token) => {
      return {
        family: token.style.fontFamily,
        style: token.style.fontStyle,
        text: token.text,
        weight: token.style.fontWeight,
      }
    })
  })
}

function collectParagraphs(
  content: TextContent,
  options: RichTextLayoutOptions,
): Paragraph[] {
  const paragraphs: Paragraph[] = []
  if (content.format === 'plain') {
    return [
      {
        align: options.align ?? 'left',
        indent: 0,
        tokens: [{ style: defaultStyle(options), text: content.value }],
      },
    ]
  }
  const document = parseRichTextHtml(content.value)
  assertDocument(document)
  function visit(block: RichTextBlock, indent: number): void {
    if (block.type === 'bullet-list' || block.type === 'ordered-list') {
      block.children.forEach((item, index) => {
        const start = paragraphs.length
        const marker =
          block.type === 'bullet-list' ? '•' : `${(block.start ?? 1) + index}.`
        const measure = options.measure ?? measureRun
        const markerWidth = measure(marker, defaultStyle(options))
        const childIndent =
          indent +
          Math.max(
            ptToMm(options.fontSize) * 1.5,
            markerWidth + ptToMm(options.fontSize) * 0.4,
          )
        if (childIndent >= options.width) {
          throw new DesignerException(trans('core.richText.characterTooWide'), {
            code: 'rich-text.character-too-wide',
          })
        }
        if (
          item.children.length > 0 &&
          item.children[0].type !== 'heading' &&
          item.children[0].type !== 'paragraph'
        ) {
          paragraphs.push({
            align: options.align ?? 'left',
            indent: childIndent,
            tokens: [],
          })
        }
        for (const child of item.children) {
          visit(child, childIndent)
        }
        if (paragraphs.length === start) {
          paragraphs.push({
            align: options.align ?? 'left',
            indent: childIndent,
            tokens: [],
          })
        }
        paragraphs[start].marker = marker
      })
      return
    }
    const base = defaultStyle(options)
    if (block.type === 'heading') {
      base.fontSize *= [2, 1.5, 1.17, 1, 0.83, 0.67][block.level - 1]
      base.fontWeight = '700'
    }
    const tokens: InlineToken[] = []
    function inline(node: RichTextInlineNode, href?: string): void {
      if (node.type === 'link') {
        const safeHref = sanitizeRichTextHref(node.href)
        node.children.forEach((child) => inline(child, safeHref))
      } else if (node.type === 'break') {
        tokens.push({ style: base, text: '\n' })
      } else {
        tokens.push({
          href,
          style: {
            ...base,
            background: node.background ?? 'transparent',
            color: node.color ?? base.color,
            fontSize: node.fontSize ?? base.fontSize,
            fontStyle: node.marks?.includes('italic')
              ? 'italic'
              : base.fontStyle,
            fontWeight: node.marks?.includes('bold') ? '700' : base.fontWeight,
            strike: node.marks?.includes('strike') ?? false,
            underline: node.marks?.includes('underline') ?? false,
          },
          text: node.text,
        })
      }
    }
    block.children.forEach((node) => inline(node))
    paragraphs.push({
      align: block.align ?? options.align ?? 'left',
      indent,
      tokens,
    })
  }
  document.children.forEach((block) => visit(block, 0))
  return paragraphs
}

function defaultStyle(options: RichTextLayoutOptions): RichTextRunStyle {
  return {
    background: 'transparent',
    color: options.color,
    fontFamily: options.fontFamily,
    fontSize: options.fontSize,
    fontStyle: options.fontStyle ?? 'normal',
    fontWeight: options.fontWeight ?? '400',
    strike: false,
    underline: false,
  }
}

function measureRun(text: string, style: RichTextRunStyle): number {
  return (
    measureTextWidth(text, buildFontCss(style, ptToPx(style.fontSize)), 0) /
    PX_PER_MM
  )
}

function assertDocument(value: unknown): asserts value is RichTextDocument {
  if (!isRichTextDocument(value)) {
    throw new DesignerException(trans('core.richText.invalidDocument'), {
      code: 'rich-text.invalid-document',
    })
  }
}

function validateOptions(options: RichTextLayoutOptions): void {
  if (
    !Number.isFinite(options.width) ||
    options.width <= 0 ||
    !Number.isFinite(options.fontSize) ||
    options.fontSize <= 0 ||
    !Number.isFinite(options.lineHeight) ||
    options.lineHeight < 1 ||
    !Number.isFinite(options.letterSpacing ?? 0)
  ) {
    throw new Error('Invalid rich text layout dimensions')
  }
}

function validateCapacity(height: number): void {
  if (!Number.isFinite(height) || height < 0) {
    throw new Error('Invalid rich text page capacity')
  }
}
