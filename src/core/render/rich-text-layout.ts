import { trans } from '@/locales/runtime'

import type { FontRequest } from './fonts'
import type {
  RichTextAlignment,
  RichTextBlock,
  RichTextDecorationStyle,
  RichTextDocument,
  RichTextImage,
  RichTextInlineNode,
  RichTextOverflowWrap,
  RichTextTextStyle,
  RichTextVerticalAlign,
  RichTextWhiteSpace,
  RichTextWordBreak,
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
import { renderRichTextImage, resolveRichTextImageBox } from './rich-text-image'
import { buildFontCss, measureTextWidth } from './text-layout'

export interface RichTextRunStyle {
  background: string
  color: string
  fontFamily: string
  fontSize: number
  fontStyle: string
  fontWeight: string
  letterSpacing?: number
  lineHeight?: 'normal' | number
  lineHeightPt?: number
  overflowWrap?: RichTextOverflowWrap
  strike: boolean
  textDecorationColor?: string
  textDecorationStyle?: RichTextDecorationStyle
  underline: boolean
  verticalAlign?: RichTextVerticalAlign
  whiteSpace?: RichTextWhiteSpace
  wordBreak?: RichTextWordBreak
  wordSpacing?: number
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
  height?: number
  href?: string
  image?: RichTextImage
  style: RichTextRunStyle
  text: string
  width: number
  x: number
  y: number
}

export interface RichTextLine {
  align?: RichTextAlignment
  height: number
  runs: RichTextRun[]
  y: number
}

export interface RichTextLayout {
  height: number
  /** 浏览器原生排版内容与当前片段在原内容中的纵向偏移（mm）。 */
  html?: string
  htmlClip?: boolean
  htmlOffset?: number
  letterSpacing: number
  lines: RichTextLine[]
  width: number
}

interface InlineToken {
  hardBreak?: boolean
  href?: string
  image?: RichTextImage
  style: RichTextRunStyle
  text: string
}

interface Paragraph {
  align: RichTextAlignment
  base: RichTextRunStyle
  indent: number
  marker?: string
  textIndent: number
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
    const paragraphStart = lines.length
    let runs: RichTextRun[] = []
    let used = 0
    let emptyStyle = paragraph.base

    function lineLeft(): number {
      return (
        paragraph.indent +
        (lines.length === paragraphStart ? paragraph.textIndent : 0)
      )
    }

    function availableWidth(): number {
      return Math.max(0.01, options.width - lineLeft())
    }

    function measureGrapheme(text: string, style: RichTextRunStyle): number {
      const width = measure(text, style)
      if (!Number.isFinite(width) || width < 0) {
        throw new Error('Invalid rich text measurement')
      }
      return Math.max(
        0,
        width +
          (/^[ \t\u00a0]$/u.test(text) ? ptToMm(style.wordSpacing ?? 0) : 0),
      )
    }

    function finishLine(last: boolean): void {
      while (runs.length) {
        const tail = runs[runs.length - 1]
        if (
          tail.text !== ' ' ||
          !['normal', 'nowrap', 'pre-line'].includes(
            tail.style.whiteSpace ?? '',
          )
        ) {
          break
        }
        runs.pop()
      }
      const tail = runs[runs.length - 1]
      used = tail ? tail.x + tail.width : 0
      const styles = runs.length
        ? runs.filter((run) => !run.image).map((run) => run.style)
        : [emptyStyle]
      if (paragraph.marker && lines.length === paragraphStart) {
        styles.push(paragraph.base)
      }
      let imageHeight = 0
      for (const run of runs) {
        imageHeight = Math.max(imageHeight, run.height ?? 0)
      }
      let ascent = imageHeight
      let descent = 0
      let requestedHeight = 0
      for (const style of styles) {
        ascent = Math.max(
          ascent,
          ptToMm(style.fontSize * 0.8) - baselineShift(style),
        )
        descent = Math.max(
          descent,
          ptToMm(style.fontSize * 0.2) + baselineShift(style),
        )
        const factor =
          style.lineHeight === 'normal'
            ? options.lineHeight
            : (style.lineHeight ?? options.lineHeight)
        requestedHeight = Math.max(
          requestedHeight,
          ptToMm(style.lineHeightPt ?? style.fontSize * factor),
        )
      }
      const height = Math.max(ascent + descent, requestedHeight, imageHeight)
      const leading = (height - ascent - descent) / 2
      const available = availableWidth()
      let offset = 0
      if (paragraph.align === 'center') {
        offset = Math.max(0, (available - used) / 2)
      } else if (paragraph.align === 'right') {
        offset = Math.max(0, available - used)
      }
      const spaces = runs.filter((run) => /^[ \t]$/u.test(run.text)).length
      const extraSpace =
        paragraph.align === 'justify' && !last && spaces > 0
          ? Math.max(0, (available - used) / spaces)
          : 0
      let distributed = 0
      for (const run of runs) {
        run.x += lineLeft() + offset + distributed
        if (run.image) {
          run.y = cursorY + leading + ascent - (run.height ?? 0)
          continue
        }
        run.y =
          cursorY +
          leading +
          ascent -
          ptToMm(run.style.fontSize * 0.8) +
          baselineShift(run.style)
        if (/^[ \t]$/u.test(run.text)) {
          distributed += extraSpace
          run.width += extraSpace
        }
      }
      const line: RichTextLine = { height, runs, y: cursorY }
      if (runs.some((run) => run.image)) {
        line.align = paragraph.align
      }
      if (paragraph.marker && lines.length === paragraphStart) {
        const style = paragraph.base
        line.runs.unshift({
          style,
          text: paragraph.marker,
          width: measure(paragraph.marker, style),
          x: Math.max(
            0,
            paragraph.indent -
              measure(paragraph.marker, style) -
              ptToMm(style.fontSize) * 0.2,
          ),
          y: cursorY + leading + ascent - ptToMm(style.fontSize * 0.8),
        })
      }
      lines.push(line)
      cursorY += height
      runs = []
      used = 0
    }

    for (const token of paragraph.tokens) {
      emptyStyle = token.style
      if (token.hardBreak) {
        finishLine(true)
        continue
      }
      if (token.image) {
        let imageBox = resolveRichTextImageBox(
          token.image,
          options.width - paragraph.indent,
        )
        if (
          runs.length &&
          used + imageBox.width > availableWidth() + 0.000001
        ) {
          finishLine(false)
        }
        imageBox = resolveRichTextImageBox(token.image, availableWidth())
        if (!imageBox.width || !imageBox.height) {
          continue
        }
        runs.push({
          height: imageBox.height,
          href: token.href,
          image: token.image,
          style: token.style,
          text: '',
          width: imageBox.width,
          x: used,
          y: 0,
        })
        used += imageBox.width
        continue
      }
      const whiteSpace = token.style.whiteSpace ?? 'pre-wrap'
      const collapse =
        whiteSpace === 'normal' ||
        whiteSpace === 'nowrap' ||
        whiteSpace === 'pre-line'
      const wrap = whiteSpace !== 'nowrap' && whiteSpace !== 'pre'
      let text = token.text.replaceAll('\r\n', '\n').replaceAll('\r', '\n')
      if (collapse) {
        text =
          whiteSpace === 'pre-line'
            ? text.replace(/[ \t\f]+/gu, ' ')
            : text.replace(/[ \t\f\n]+/gu, ' ')
      }
      const wordBreak = token.style.wordBreak ?? 'normal'
      const overflowWrap = token.style.overflowWrap ?? 'anywhere'
      const pieces =
        wordBreak === 'keep-all'
          ? text.split(/([ \t\n]+)/u)
          : [...wordSegmenter.segment(text)].map((entry) => entry.segment)
      for (const segment of pieces) {
        for (const piece of segment.split(/(\n)/u)) {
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
          const spacing = ptToMm(token.style.letterSpacing ?? letterSpacing)
          const pieceWidth =
            graphemes.reduce(
              (width, grapheme) =>
                width + measureGrapheme(grapheme, token.style),
              0,
            ) +
            spacing * Math.max(0, graphemes.length - 1)
          const canBreakInside =
            wordBreak === 'break-all' || overflowWrap !== 'normal'
          if (
            wrap &&
            wordBreak !== 'break-all' &&
            runs.length &&
            used + spacing + pieceWidth > availableWidth() + 0.000001 &&
            (!canBreakInside || pieceWidth <= availableWidth()) &&
            !/^[ \t]+$/u.test(piece)
          ) {
            finishLine(false)
          }
          for (const grapheme of graphemes) {
            if (
              collapse &&
              grapheme === ' ' &&
              (!runs.length || runs[runs.length - 1].text === ' ')
            ) {
              continue
            }
            const width = measureGrapheme(grapheme, token.style)
            if (wrap && width > availableWidth() + 0.000001) {
              throw new DesignerException(
                trans('core.richText.characterTooWide'),
                { code: 'rich-text.character-too-wide' },
              )
            }
            if (
              wrap &&
              canBreakInside &&
              runs.length &&
              used + spacing + width > availableWidth() + 0.000001
            ) {
              finishLine(false)
            }
            if (collapse && !runs.length && grapheme === ' ') {
              continue
            }
            const gap = runs.length ? spacing : 0
            runs.push({
              href: token.href,
              style: token.style,
              text: grapheme,
              width,
              x: used + gap,
              y: 0,
            })
            used += gap + width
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
  let sourceOffset = 0
  validateCapacity(capacity)
  for (const originalLine of layout.lines) {
    let line = originalLine
    if (
      line.height > capacity + 0.000001 ||
      height + line.height > capacity + 0.000001
    ) {
      chunks.push({
        ...layout,
        height,
        ...(layout.html
          ? {
              htmlClip: true,
              htmlOffset: (layout.htmlOffset ?? 0) + sourceOffset,
            }
          : {}),
        lines,
      })
      sourceOffset = originalLine.y
      lines = []
      height = 0
      index += 1
      capacity = getAvailableHeight(index)
      validateCapacity(capacity)
      if (line.height > capacity + 0.000001) {
        // 独占一行的图片不可拆页；按续页高度等比收缩。
        if (capacity > 0 && line.runs.length === 1 && line.runs[0].image) {
          const scale = capacity / line.height
          line = scaleRichTextImageLine(line, scale)
        } else {
          throw new DesignerException(trans('core.richText.lineTooTall'), {
            code: 'rich-text.line-too-tall',
          })
        }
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
    chunks.push({
      ...layout,
      height,
      ...(layout.html
        ? {
            htmlClip: true,
            htmlOffset: (layout.htmlOffset ?? 0) + sourceOffset,
          }
        : {}),
      lines,
    })
  }
  return chunks
}

/** 图片独占行缩放后仍沿用段落对齐，供分页及片段恢复共用。 */
export function scaleRichTextImageLine(
  line: RichTextLine,
  scale: number,
): RichTextLine {
  const run = line.runs[0]
  if (line.runs.length !== 1 || !run.image) {
    return line
  }
  const width = run.width * scale
  let offset = 0
  if (line.align === 'center') {
    offset = (run.width - width) / 2
  } else if (line.align === 'right') {
    offset = run.width - width
  }
  return {
    ...line,
    height: line.height * scale,
    runs: [
      {
        ...run,
        height: (run.height ?? line.height) * scale,
        width,
        x: run.x + offset,
        y: line.y + (run.y - line.y) * scale,
      },
    ],
  }
}

/** 输出显式定位的行片段，浏览器无需重新决定换行。 */
export function renderRichTextLayoutHtml(
  layout: RichTextLayout,
  pxPerMm = PX_PER_MM,
): string {
  if (!Number.isFinite(pxPerMm) || pxPerMm <= 0) {
    throw new Error('Invalid rich text pixel density')
  }
  if (layout.html) {
    const scale = pxPerMm / PX_PER_MM
    const height = layout.height * pxPerMm
    const offset = (layout.htmlOffset ?? 0) * PX_PER_MM
    return `<div class="rich-text__layout" style="position:relative;flex-shrink:0;overflow:${layout.htmlClip ? 'hidden' : 'visible'};width:${layout.width * pxPerMm}px;height:${height}px"><div style="position:absolute;left:0;top:0;transform-origin:top left;transform:scale(${scale})"><div style="position:relative;top:${-offset}px">${layout.html}</div></div></div>`
  }
  const runs = layout.lines
    .flatMap((line) => line.runs)
    .map((run) => {
      if (run.image) {
        const image = renderRichTextImage(run.image, {
          height: `${(run.height ?? 0) * pxPerMm}px`,
          left: `${run.x * pxPerMm}px`,
          maxHeight: 'none',
          maxWidth: 'none',
          minHeight: '0',
          minWidth: '0',
          position: 'absolute',
          top: `${run.y * pxPerMm}px`,
          width: `${run.width * pxPerMm}px`,
        })
        return run.href
          ? `<a href="${escapeHtml(run.href)}">${image}</a>`
          : image
      }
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
        textDecorationColor: run.style.textDecorationColor,
        textDecorationStyle: run.style.textDecorationStyle,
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
        base: defaultStyle(options),
        indent: 0,
        textIndent: 0,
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
            base: defaultStyle(options),
            indent: childIndent,
            textIndent: 0,
            tokens: [],
          })
        }
        for (const child of item.children) {
          visit(child, childIndent)
        }
        if (paragraphs.length === start) {
          paragraphs.push({
            align: options.align ?? 'left',
            base: defaultStyle(options),
            indent: childIndent,
            textIndent: 0,
            tokens: [],
          })
        }
        paragraphs[start].marker = marker
      })
      return
    }
    let base = defaultStyle(options)
    if (block.type === 'heading') {
      base.fontSize *= [2, 1.5, 1.17, 1, 0.83, 0.67][block.level - 1]
      base.fontWeight = '700'
    }
    // HTML 解析已将继承样式展开到文本节点，避免再次叠加块样式。
    const textBase = base
    const tokens: InlineToken[] = []
    const blockStyle = block.style
    base = resolveRunStyle(blockStyle ?? {}, base)
    function inline(node: RichTextInlineNode, href?: string): void {
      if (node.type === 'link') {
        const safeHref = sanitizeRichTextHref(node.href)
        node.children.forEach((child) => inline(child, safeHref))
      } else if (node.type === 'break') {
        tokens.push({ hardBreak: true, style: base, text: '\n' })
      } else if (node.type === 'image') {
        tokens.push({
          href,
          image: node,
          style: base,
          text: '',
        })
      } else {
        tokens.push({
          href,
          style: resolveRunStyle(node, textBase),
          text: node.text,
        })
      }
    }
    block.children.forEach((node) => inline(node))
    paragraphs.push({
      align: block.align ?? options.align ?? 'left',
      base,
      indent,
      textIndent: blockStyle?.textIndent ?? 0,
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
    letterSpacing: options.letterSpacing ?? 0,
    lineHeight: options.lineHeight,
    strike: false,
    underline: false,
    verticalAlign: 'baseline',
    wordSpacing: 0,
  }
}

function resolveRunStyle(
  node: RichTextTextStyle,
  base: RichTextRunStyle,
): RichTextRunStyle {
  const style: RichTextRunStyle = {
    ...base,
    ...node,
    background: node.background ?? base.background,
    color: node.color ?? base.color,
    fontFamily: node.fontFamily ?? base.fontFamily,
    fontSize: node.fontSize ?? base.fontSize,
    fontStyle:
      node.fontStyle ??
      (node.marks?.includes('italic') ? 'italic' : base.fontStyle),
    fontWeight:
      node.fontWeight ??
      (node.marks?.includes('bold') ? '700' : base.fontWeight),
    strike:
      node.marks === undefined ? base.strike : node.marks.includes('strike'),
    underline:
      node.marks === undefined
        ? base.underline
        : node.marks.includes('underline'),
  }
  if (node.lineHeight !== undefined) {
    delete style.lineHeightPt
  }
  if (style.verticalAlign === 'super' || style.verticalAlign === 'sub') {
    style.fontSize = (node.fontSize ?? base.fontSize) * 0.8
  }
  return style
}

function baselineShift(style: RichTextRunStyle): number {
  if (style.verticalAlign === 'super') {
    return -ptToMm(style.fontSize * 0.35)
  }
  if (style.verticalAlign === 'sub') {
    return ptToMm(style.fontSize * 0.2)
  }
  return 0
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
