import { trans } from '@/locales/runtime'

import type { RichTextImage } from './rich-text-image'

import { DesignerException } from '../errors'
import { escapeHtml, styleToString } from './html'
import { parseRichTextHtml } from './rich-text-html'
import { isRichTextImage, renderRichTextImage } from './rich-text-image'

export { parseRichTextHtml, RICH_TEXT_STYLE_ALLOWLIST } from './rich-text-html'
export type {
  RichTextImage,
  RichTextImageFit,
  RichTextImageWidth,
} from './rich-text-image'

export type RichTextMark = 'bold' | 'italic' | 'strike' | 'underline'
export type RichTextAlignment = 'center' | 'justify' | 'left' | 'right'
export type RichTextVerticalAlign = 'baseline' | 'sub' | 'super'

export interface RichTextBlockStyle extends RichTextTextStyle {
  /** 首行缩进，单位 mm。 */
  textIndent?: number
}

export type RichTextWhiteSpace =
  'break-spaces' | 'normal' | 'nowrap' | 'pre' | 'pre-line' | 'pre-wrap'
export type RichTextWordBreak = 'break-all' | 'keep-all' | 'normal'
export type RichTextOverflowWrap = 'anywhere' | 'break-word' | 'normal'
export type RichTextDecorationStyle =
  'dashed' | 'dotted' | 'double' | 'solid' | 'wavy'

export interface RichTextTextStyle {
  background?: string
  /** 白名单颜色：#RGB、#RRGGBB 或 transparent。 */
  color?: string
  fontFamily?: string
  /** 字号单位 pt。 */
  fontSize?: number
  fontStyle?: 'italic' | 'normal'
  fontWeight?: string
  letterSpacing?: number
  lineHeight?: 'normal' | number
  /** 固定行高，单位 pt；优先于倍数。 */
  lineHeightPt?: number
  marks?: RichTextMark[]
  overflowWrap?: RichTextOverflowWrap
  textDecorationColor?: string
  textDecorationStyle?: RichTextDecorationStyle
  verticalAlign?: RichTextVerticalAlign
  whiteSpace?: RichTextWhiteSpace
  wordBreak?: RichTextWordBreak
  wordSpacing?: number
}

export interface RichTextText extends RichTextTextStyle {
  text: string
  type: 'text'
}

export interface RichTextBreak {
  type: 'break'
}

export interface RichTextInlineLink {
  children: (RichTextBreak | RichTextImage | RichTextText)[]
  href: string
  type: 'link'
}

export type RichTextInlineNode =
  RichTextBreak | RichTextImage | RichTextInlineLink | RichTextText

export interface RichTextParagraph {
  align?: RichTextAlignment
  children: RichTextInlineNode[]
  style?: RichTextBlockStyle
  type: 'paragraph'
}

export interface RichTextHeading {
  align?: RichTextAlignment
  children: RichTextInlineNode[]
  level: 1 | 2 | 3 | 4 | 5 | 6
  style?: RichTextBlockStyle
  type: 'heading'
}

export interface RichTextListItem {
  children: RichTextBlock[]
  type: 'list-item'
}

interface RichTextListContent {
  children: RichTextListItem[]
  /** 有序列表起始编号。 */
  start?: number
}

export type RichTextList = RichTextListContent &
  ({ type: 'bullet-list' } | { type: 'ordered-list' })

export type RichTextBlock = RichTextHeading | RichTextList | RichTextParagraph

export interface RichTextDocument {
  children: RichTextBlock[]
  type: 'doc'
}

/** 唯一内容来源；format 只决定是否将字符串作为 HTML 解析。 */
export interface TextContent {
  format: 'plain' | 'rich'
  value: string
}

const marks: readonly string[] = ['bold', 'italic', 'underline', 'strike']
const alignments: readonly string[] = ['left', 'center', 'right', 'justify']
const maximumDepth = 32
const maximumNodes = 100000

/** 完整验证结构，拒绝循环引用、超深内容及不受支持的节点和样式。 */
export function isRichTextDocument(value: unknown): value is RichTextDocument {
  let remainingNodes = maximumNodes
  const ancestors = new Set<object>()

  function validate(
    node: unknown,
    kind: 'block' | 'doc' | 'inline' | 'item' | 'leaf',
    depth: number,
  ): boolean {
    remainingNodes -= 1
    if (
      !isRecord(node) ||
      depth > maximumDepth ||
      remainingNodes < 0 ||
      ancestors.has(node)
    ) {
      return false
    }

    ancestors.add(node)
    let isValidNode = false

    if (kind === 'doc') {
      isValidNode =
        node.type === 'doc' && validateChildren(node.children, 'block', depth)
    } else if (kind === 'block') {
      if (node.type === 'paragraph' || node.type === 'heading') {
        isValidNode =
          (node.align === undefined ||
            (typeof node.align === 'string' &&
              alignments.includes(node.align))) &&
          (node.type !== 'heading' ||
            (Number.isInteger(node.level) &&
              Number(node.level) >= 1 &&
              Number(node.level) <= 6)) &&
          validateBlockStyle(node.style) &&
          validateChildren(node.children, 'inline', depth)
      } else if (node.type === 'bullet-list' || node.type === 'ordered-list') {
        isValidNode =
          (node.start === undefined ||
            (Number.isSafeInteger(node.start) && Number(node.start) >= 1)) &&
          validateChildren(node.children, 'item', depth)
      }
    } else if (kind === 'item') {
      isValidNode =
        node.type === 'list-item' &&
        validateChildren(node.children, 'block', depth)
    } else if (node.type === 'text') {
      isValidNode = isValidTextNode(node)
    } else if (node.type === 'break') {
      isValidNode = true
    } else if (node.type === 'image') {
      isValidNode = isRichTextImage(node)
    } else if (kind === 'inline' && node.type === 'link') {
      isValidNode =
        typeof node.href === 'string' &&
        validateChildren(node.children, 'leaf', depth)
    }

    ancestors.delete(node)
    return isValidNode
  }

  function validateChildren(
    children: unknown,
    kind: 'block' | 'inline' | 'item' | 'leaf',
    depth: number,
  ): boolean {
    return (
      Array.isArray(children) &&
      children.every((child) => validate(child, kind, depth + 1))
    )
  }

  function validateBlockStyle(value: unknown): boolean {
    if (value === undefined) {
      return true
    }
    if (!isRecord(value)) {
      return false
    }
    return (
      isValidTextStyle(value) && isOptionalNumber(value.textIndent, -1000, 1000)
    )
  }

  return validate(value, 'doc', 0)
}

export function renderTextContentHtml(content: TextContent): string {
  if (content.format === 'plain') {
    return escapeHtml(content.value)
  }

  return renderRichTextHtml(parseRichTextHtml(content.value))
}

export function renderRichTextHtml(document: RichTextDocument): string {
  assertRichText(document)

  const content = document.children.map(renderBlock).join('')

  return `<div class="rich-text__content" style="white-space:pre-wrap;overflow-wrap:anywhere">${content}</div>`
}

/** 用于检索与资源收集；不作为富文本 PDF 渲染的替代。 */
export function richTextToPlainText(
  document: RichTextDocument | string,
): string {
  document =
    typeof document === 'string' ? parseRichTextHtml(document) : document
  assertRichText(document)

  return document.children.map(flattenBlock).join('\n')
}

function renderBlock(block: RichTextBlock): string {
  if (block.type === 'bullet-list' || block.type === 'ordered-list') {
    const tag = block.type === 'bullet-list' ? 'ul' : 'ol'
    const start =
      block.type === 'ordered-list' && block.start !== undefined
        ? ` start="${block.start}"`
        : ''
    const items = block.children
      .map((item) => {
        return `<li style="margin:0;padding:0">${item.children.map(renderBlock).join('')}</li>`
      })
      .join('')
    return `<${tag}${start} style="margin:0;padding:0 0 0 1.5em">${items}</${tag}>`
  }
  const tag = block.type === 'heading' ? `h${block.level}` : 'p'
  const alignment =
    block.type === 'heading' || block.type === 'paragraph'
      ? block.align
      : undefined
  const style = styleToString({
    margin: '0',
    padding: '0',
    textAlign: alignment,
    ...textStyleToCss(block.style ?? {}),
    textIndent:
      block.style?.textIndent === undefined
        ? undefined
        : String(block.style.textIndent) + 'mm',
  })
  const content = block.children.map((node) => renderInline(node)).join('')
  return `<${tag} style="${style}">${content || '<br />'}</${tag}>`
}

function renderInline(node: RichTextInlineNode): string {
  if (node.type === 'break') {
    return '<br />'
  }
  if (node.type === 'image') {
    return renderRichTextImage(node)
  }
  if (node.type === 'link') {
    const content = node.children.map(renderInline).join('')
    const href = sanitizeRichTextHref(node.href)
    if (href === undefined) {
      return content
    }
    return `<a href="${escapeHtml(href)}">${content}</a>`
  }
  let content = escapeHtml(node.text)
  for (const mark of new Set(node.marks)) {
    if (mark === 'bold') {
      content = `<strong>${content}</strong>`
    } else if (mark === 'italic') {
      content = `<em>${content}</em>`
    } else if (mark === 'underline') {
      content = `<u>${content}</u>`
    } else if (mark === 'strike') {
      content = `<s>${content}</s>`
    }
  }
  const css = textStyleToCss(node)
  if (node.verticalAlign === 'super' || node.verticalAlign === 'sub') {
    const tag = node.verticalAlign === 'super' ? 'sup' : 'sub'
    content = `<${tag}>${content}</${tag}>`
    delete css.verticalAlign
  }
  const style = styleToString(css)
  if (style) {
    return `<span style="${style}">${content}</span>`
  }
  return content
}

function textStyleToCss(
  node: RichTextTextStyle,
): Record<string, number | string | undefined> {
  return {
    backgroundColor: node.background,
    color: node.color,
    fontFamily: node.fontFamily,
    fontSize: node.fontSize === undefined ? undefined : `${node.fontSize}pt`,
    fontStyle: node.fontStyle,
    fontWeight: node.fontWeight,
    letterSpacing:
      node.letterSpacing === undefined ? undefined : `${node.letterSpacing}pt`,
    lineHeight:
      node.lineHeightPt === undefined
        ? node.lineHeight
        : `${node.lineHeightPt}pt`,
    overflowWrap: node.overflowWrap,
    textDecorationColor: node.textDecorationColor,
    textDecorationLine:
      node.marks === undefined
        ? undefined
        : [
            node.marks.includes('underline') ? 'underline' : '',
            node.marks.includes('strike') ? 'line-through' : '',
          ]
            .filter(Boolean)
            .join(' ') || 'none',
    textDecorationStyle: node.textDecorationStyle,
    verticalAlign: node.verticalAlign,
    whiteSpace: node.whiteSpace,
    wordBreak: node.wordBreak,
    wordSpacing:
      node.wordSpacing === undefined ? undefined : `${node.wordSpacing}pt`,
  }
}

function flattenBlock(block: RichTextBlock): string {
  if (block.type === 'bullet-list' || block.type === 'ordered-list') {
    return block.children
      .map((item) => {
        return item.children.map(flattenBlock).join('\n')
      })
      .join('\n')
  }
  return block.children.map((node) => flattenInline(node)).join('')
}

function flattenInline(node: RichTextInlineNode): string {
  if (node.type === 'break') {
    return '\n'
  }
  if (node.type === 'link') {
    return node.children.map(flattenInline).join('')
  }
  if (node.type === 'image') {
    return node.alt ?? ''
  }
  return node.text
}

export function sanitizeRichTextHref(value: string): string | undefined {
  const href = value.trim()
  if (
    Array.from(href).some((character) => {
      const code = character.charCodeAt(0)
      return code < 32 || code === 127
    })
  ) {
    return undefined
  }
  if (/^(https?:\/\/|mailto:|tel:|#)/i.test(href)) {
    return href
  }
  return undefined
}

function isValidTextNode(node: Record<string, unknown>): boolean {
  return typeof node.text === 'string' && isValidTextStyle(node)
}

function isValidTextStyle(node: Record<string, unknown>): boolean {
  return (
    (node.marks === undefined ||
      (Array.isArray(node.marks) &&
        node.marks.every(
          (mark) => typeof mark === 'string' && marks.includes(mark),
        ))) &&
    isValidColor(node.color) &&
    isValidColor(node.background) &&
    (node.fontFamily === undefined ||
      (typeof node.fontFamily === 'string' &&
        node.fontFamily.length > 0 &&
        node.fontFamily.length <= 200 &&
        /^[\p{L}\p{N}\s_-]+$/u.test(node.fontFamily))) &&
    (node.fontSize === undefined ||
      (typeof node.fontSize === 'number' &&
        Number.isFinite(node.fontSize) &&
        node.fontSize >= 4 &&
        node.fontSize <= 300)) &&
    (node.fontStyle === undefined ||
      node.fontStyle === 'normal' ||
      node.fontStyle === 'italic') &&
    (node.fontWeight === undefined ||
      (typeof node.fontWeight === 'string' &&
        /^(normal|bold|[1-9]00)$/u.test(node.fontWeight))) &&
    isOptionalNumber(node.letterSpacing, -100, 100) &&
    (node.lineHeight === 'normal' ||
      isOptionalNumber(node.lineHeight, 0.1, 20)) &&
    isOptionalNumber(node.lineHeightPt, 0.1, 1000) &&
    isOptionalNumber(node.wordSpacing, -100, 100) &&
    (node.verticalAlign === undefined ||
      node.verticalAlign === 'baseline' ||
      node.verticalAlign === 'super' ||
      node.verticalAlign === 'sub') &&
    isOptionalEnum(node.whiteSpace, [
      'normal',
      'nowrap',
      'pre',
      'pre-line',
      'pre-wrap',
      'break-spaces',
    ]) &&
    isOptionalEnum(node.wordBreak, ['normal', 'break-all', 'keep-all']) &&
    isOptionalEnum(node.overflowWrap, ['normal', 'break-word', 'anywhere']) &&
    isValidColor(node.textDecorationColor) &&
    isOptionalEnum(node.textDecorationStyle, [
      'solid',
      'double',
      'dotted',
      'dashed',
      'wavy',
    ])
  )
}

function isOptionalNumber(value: unknown, min: number, max: number): boolean {
  return (
    value === undefined ||
    (typeof value === 'number' &&
      Number.isFinite(value) &&
      value >= min &&
      value <= max)
  )
}

function isOptionalEnum(value: unknown, values: string[]): boolean {
  return (
    value === undefined || (typeof value === 'string' && values.includes(value))
  )
}

function isValidColor(value: unknown): boolean {
  return (
    value === undefined ||
    (typeof value === 'string' &&
      /^(#[\da-f]{3}|#[\da-f]{6}|transparent)$/i.test(value))
  )
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function assertRichText(value: unknown): asserts value is RichTextDocument {
  if (!isRichTextDocument(value)) {
    throw new DesignerException(trans('core.richText.invalidDocument'), {
      code: 'rich-text.invalid-document',
    })
  }
}
