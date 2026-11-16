import type { DefaultTreeAdapterTypes } from 'parse5'

import { parseFragment } from 'parse5'

import { trans } from '@/locales/runtime'

import type {
  RichTextAlignment,
  RichTextBlock,
  RichTextBlockStyle,
  RichTextDocument,
  RichTextImage,
  RichTextInlineNode,
  RichTextMark,
  RichTextText,
} from './rich-text'

import { DesignerException } from '../errors'
import { resolvePdfColor } from './color'
import { escapeHtml } from './html'
import {
  renderRichTextImage,
  sanitizeRichTextImageSrc,
} from './rich-text-image'

type HtmlNode = DefaultTreeAdapterTypes.ChildNode
type HtmlElement = DefaultTreeAdapterTypes.Element
type TextStyle = Omit<RichTextText, 'text' | 'type'>

export const RICH_TEXT_STYLE_ALLOWLIST = [
  'color',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'text-align',
  'text-decoration',
  'text-decoration-color',
  'text-decoration-line',
  'text-decoration-style',
  'text-indent',
  'line-height',
  'letter-spacing',
  'word-spacing',
  'white-space',
  'word-break',
  'overflow-wrap',
  'vertical-align',
  'margin',
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'padding',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'border',
  'border-top',
  'border-right',
  'border-bottom',
  'border-left',
  'border-width',
  'border-style',
  'border-color',
  'border-radius',
  'background-color',
  'width',
  'height',
  'min-width',
  'min-height',
  'max-width',
  'max-height',
  'object-fit',
  'object-position',
] as const

const styleAllowlist = new Set<string>(RICH_TEXT_STYLE_ALLOWLIST)

const ignoredTags = new Set([
  'audio',
  'button',
  'embed',
  'iframe',
  'input',
  'math',
  'noscript',
  'object',
  'script',
  'style',
  'svg',
  'template',
  'textarea',
  'video',
])
const blockTags = new Set([
  'article',
  'blockquote',
  'div',
  'footer',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'header',
  'li',
  'ol',
  'p',
  'pre',
  'section',
  'ul',
])
const tagMarks: Partial<Record<string, RichTextMark>> = {
  b: 'bold',
  del: 'strike',
  em: 'italic',
  i: 'italic',
  s: 'strike',
  strike: 'strike',
  strong: 'bold',
  u: 'underline',
}
const namedColors: Record<string, string> = {
  black: '#000000',
  blue: '#0000ff',
  gray: '#808080',
  green: '#008000',
  grey: '#808080',
  orange: '#ffa500',
  purple: '#800080',
  red: '#ff0000',
  white: '#ffffff',
  yellow: '#ffff00',
}

/** 保留白名单 CSS 与嵌套盒模型，由浏览器统一排版；输出同时适用于 XHTML。 */
export function sanitizeRichTextHtml(html: string): string {
  const root = parseFragment(html)
  let remaining = 100000
  const inlineTags = new Set([
    'a',
    'b',
    'br',
    'code',
    'del',
    'em',
    'font',
    'i',
    'img',
    'mark',
    's',
    'small',
    'span',
    'strike',
    'strong',
    'sub',
    'sup',
    'u',
  ])

  function render(node: HtmlNode, depth: number): string {
    remaining -= 1
    if (depth > 32 || remaining < 0) {
      throw new DesignerException(trans('core.richText.invalidDocument'), {
        code: 'rich-text.invalid-document',
      })
    }
    if ('value' in node) {
      return escapeHtml(node.value)
    }
    if (!('tagName' in node) || ignoredTags.has(node.tagName)) {
      return ''
    }
    const children = node.childNodes
      .map((child) => render(child, depth + 1))
      .join('')
    if (!blockTags.has(node.tagName) && !inlineTags.has(node.tagName)) {
      return children
    }
    const declarations = readSafeDeclarations(node)
    const css = declarations.map(([key, value]) => `${key}:${value}`).join(';')
    if (node.tagName === 'img') {
      return renderRichTextImage(
        readRichTextImage(node),
        `box-sizing:border-box;${css}`,
      )
    }
    const defaults = ['all:unset', 'box-sizing:border-box']
    if (blockTags.has(node.tagName)) {
      defaults.push('display:block')
    }
    if (/^h[1-6]$/u.test(node.tagName)) {
      defaults.push(
        `font-size:${[2, 1.5, 1.17, 1, 0.83, 0.67][Number(node.tagName[1]) - 1]}em`,
        'font-weight:bold',
      )
    }
    if (node.tagName === 'ul' || node.tagName === 'ol') {
      defaults.push(
        'padding-left:1.5em',
        `list-style-type:${node.tagName === 'ol' ? 'decimal' : 'disc'}`,
      )
    }
    if (node.tagName === 'li') {
      defaults.push('display:list-item')
    }
    const mark = tagMarks[node.tagName]
    if (mark === 'bold') {
      defaults.push('font-weight:bold')
    } else if (mark === 'italic') {
      defaults.push('font-style:italic')
    } else if (mark === 'underline' || mark === 'strike') {
      defaults.push(
        `text-decoration:${mark === 'strike' ? 'line-through' : 'underline'}`,
      )
    }
    if (node.tagName === 'sup' || node.tagName === 'sub') {
      defaults.push(
        'font-size:80%',
        `vertical-align:${node.tagName === 'sup' ? 'super' : 'sub'}`,
      )
    }
    if (node.tagName === 'a') {
      defaults.push('color:inherit', 'text-decoration:inherit')
    }
    if (node.tagName === 'font') {
      const color = readColor(attribute(node, 'color'))
      const family = readFontFamily(attribute(node, 'face'))
      if (color) {
        defaults.push(`color:${color}`)
      }
      if (family) {
        defaults.push(`font-family:${family}`)
      }
    }
    let attributes = ` style="${escapeHtml([...defaults, css].join(';'))}"`
    if (node.tagName === 'a') {
      const href = sanitizeRichTextHref(attribute(node, 'href') ?? '')
      if (href) {
        attributes += ` href="${escapeHtml(href)}"`
      }
    }
    if (node.tagName === 'ol') {
      const start = Number(attribute(node, 'start'))
      if (Number.isSafeInteger(start) && start > 0) {
        attributes += ` start="${start}"`
      }
    }
    if (node.tagName === 'br') {
      return `<br${attributes} />`
    }
    return `<${node.tagName}${attributes}>${children}</${node.tagName}>`
  }

  return root.childNodes.map((node) => render(node, 0)).join('')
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

/** HTML 仅转换为已有布局支持的节点与样式，不执行脚本或加载外部资源。 */
export function parseRichTextHtml(html: string): RichTextDocument {
  const root = parseFragment(html)
  let remaining = 100000

  function checkLimit(depth: number): void {
    remaining -= 1
    if (depth > 32 || remaining < 0) {
      throw new DesignerException(trans('core.richText.invalidDocument'), {
        code: 'rich-text.invalid-document',
      })
    }
  }

  function inline(
    node: HtmlNode,
    inherited: TextStyle,
    depth: number,
  ): RichTextInlineNode[] {
    checkLimit(depth)
    if ('value' in node) {
      return [{ ...inherited, text: node.value, type: 'text' }]
    }
    if (!('tagName' in node) || ignoredTags.has(node.tagName)) {
      return []
    }
    if (node.tagName === 'img') {
      return [readRichTextImage(node)]
    }
    if (node.tagName === 'br') {
      return [{ type: 'break' }]
    }
    const style = readTextStyle(node, inherited)
    const children = node.childNodes.flatMap((child) =>
      inline(child, style, depth + 1),
    )
    if (node.tagName === 'a') {
      return [
        {
          children: children.flatMap((child) => {
            return child.type === 'link' ? child.children : [child]
          }),
          href: attribute(node, 'href') ?? '',
          type: 'link',
        },
      ]
    }
    return children
  }

  function blocks(
    nodes: HtmlNode[],
    inherited: TextStyle,
    depth: number,
    align?: RichTextAlignment,
    blockStyle?: RichTextBlockStyle,
  ): RichTextBlock[] {
    const result: RichTextBlock[] = []
    let pending: RichTextInlineNode[] = []

    function flush(): void {
      if (pending.some(hasVisibleInlineContent)) {
        result.push({
          align,
          children: pending,
          style: blockStyle,
          type: 'paragraph',
        })
      }
      pending = []
    }

    for (const node of nodes) {
      if (!('tagName' in node) || !blockTags.has(node.tagName)) {
        pending.push(...inline(node, inherited, depth))
        continue
      }
      checkLimit(depth)
      flush()
      const style = readTextStyle(node, inherited)
      const declarations = readDeclarations(node)
      const alignment = readAlignment(declarations['text-align']) ?? align
      const currentBlockStyle = readBlockStyle(declarations, style, blockStyle)
      if (node.tagName === 'ul' || node.tagName === 'ol') {
        const start = Number(attribute(node, 'start'))
        result.push({
          children: node.childNodes.flatMap((child) => {
            if (!('tagName' in child) || child.tagName !== 'li') {
              return []
            }
            checkLimit(depth + 1)
            return [
              {
                children: blocks(
                  child.childNodes,
                  readTextStyle(child, style),
                  depth + 2,
                  alignment,
                  readBlockStyle(
                    readDeclarations(child),
                    readTextStyle(child, style),
                    currentBlockStyle,
                  ),
                ),
                type: 'list-item' as const,
              },
            ]
          }),
          ...(Number.isSafeInteger(start) && start > 0 ? { start } : {}),
          type: node.tagName === 'ol' ? 'ordered-list' : 'bullet-list',
        })
      } else if (/^h[1-6]$/u.test(node.tagName)) {
        result.push({
          align: alignment,
          children: node.childNodes.flatMap((child) =>
            inline(child, style, depth + 1),
          ),
          level: Number(node.tagName.slice(1)) as 1 | 2 | 3 | 4 | 5 | 6,
          style: currentBlockStyle,
          type: 'heading',
        })
      } else {
        const children = blocks(
          node.childNodes,
          style,
          depth + 1,
          alignment,
          currentBlockStyle,
        )
        result.push(
          ...(children.length
            ? children
            : [
                {
                  align: alignment,
                  children: [],
                  style: currentBlockStyle,
                  type: 'paragraph' as const,
                },
              ]),
        )
      }
    }
    flush()
    return result
  }

  return { children: blocks(root.childNodes, {}, 0), type: 'doc' }
}

function hasVisibleInlineContent(node: RichTextInlineNode): boolean {
  if (node.type === 'text') {
    return node.text.trim().length > 0
  }
  if (node.type === 'image') {
    return true
  }
  if (node.type === 'link') {
    return node.children.some(hasVisibleInlineContent)
  }
  return true
}

function attribute(element: HtmlElement, name: string): string | undefined {
  return element.attrs.find((item) => item.name === name)?.value
}

function readSafeDeclarations(element: HtmlElement): [string, string][] {
  const declarations: [string, string][] = []
  for (const declaration of (attribute(element, 'style') ?? '').split(';')) {
    const separator = declaration.indexOf(':')
    if (separator < 0) {
      continue
    }
    const key = declaration.slice(0, separator).trim().toLowerCase()
    const rawValue = declaration.slice(separator + 1).trim()
    const value = key === 'font-family' ? rawValue : rawValue.toLowerCase()
    if (!styleAllowlist.has(key) || !isSafeCssValue(value)) {
      continue
    }
    declarations.push([key, value])
  }
  return declarations
}

function readDeclarations(element: HtmlElement): Record<string, string> {
  const css: Record<string, string> = {}
  for (const [key, value] of readSafeDeclarations(element)) {
    if (key === 'text-decoration') {
      const tokens = value.match(/rgba?\([^)]*\)|[^\s]+/gu) ?? []
      const lines = tokens.filter((token) =>
        ['line-through', 'none', 'underline'].includes(token),
      )
      const decorationStyle = tokens.find((token) =>
        ['dashed', 'dotted', 'double', 'solid', 'wavy'].includes(token),
      )
      const color = tokens.find(
        (token) => token === 'currentcolor' || readColor(token),
      )
      if (
        tokens.length &&
        tokens.every(
          (token) =>
            lines.includes(token) ||
            token === decorationStyle ||
            token === color,
        )
      ) {
        delete css['text-decoration-line']
        delete css['text-decoration-style']
        delete css['text-decoration-color']
        css['text-decoration-line'] = lines.join(' ') || 'none'
        css['text-decoration-style'] = decorationStyle ?? 'solid'
        css['text-decoration-color'] = color ?? 'currentcolor'
      }
    } else {
      delete css[key]
      css[key] = value
    }
  }
  return css
}

function readAlignment(value?: string): RichTextAlignment | undefined {
  if (
    value === 'left' ||
    value === 'center' ||
    value === 'right' ||
    value === 'justify'
  ) {
    return value
  }
  return undefined
}

function readColor(value?: string): string | undefined {
  if (value === 'transparent') {
    return value
  }
  return namedColors[value ?? ''] ?? resolvePdfColor(value) ?? undefined
}

function readTextStyle(element: HtmlElement, inherited: TextStyle): TextStyle {
  const css = readDeclarations(element)
  const style: TextStyle = { ...inherited }
  const marks = new Set(inherited.marks)
  const mark = tagMarks[element.tagName]
  if (mark) {
    marks.add(mark)
    if (mark === 'bold') {
      style.fontWeight = '700'
    } else if (mark === 'italic') {
      style.fontStyle = 'italic'
    }
  }
  const weight = css['font-weight']
  if (weight && /^(normal|bold|[1-9]00)$/u.test(weight)) {
    style.fontWeight = weight.replace('normal', '400').replace('bold', '700')
    marks.delete('bold')
    if (Number(style.fontWeight) >= 600) {
      marks.add('bold')
    }
  }
  if (css['font-style'] === 'italic' || css['font-style'] === 'normal') {
    style.fontStyle = css['font-style']
    marks.delete('italic')
    if (style.fontStyle === 'italic') {
      marks.add('italic')
    }
  }
  const decoration = css['text-decoration-line']
  if (decoration !== undefined) {
    const tokens = decoration.split(/\s+/u)
    const lines = tokens.filter((token) =>
      ['line-through', 'none', 'underline'].includes(token),
    )
    if (tokens.length && lines.length === tokens.length) {
      marks.delete('underline')
      marks.delete('strike')
      if (lines.includes('underline')) {
        marks.add('underline')
      }
      if (lines.includes('line-through')) {
        marks.add('strike')
      }
    }
    for (const token of tokens) {
      const decorationStyle = readEnum(token, [
        'solid',
        'double',
        'dotted',
        'dashed',
        'wavy',
      ] as const)
      const decorationColor = readColor(token)
      if (decorationStyle) {
        style.textDecorationStyle = decorationStyle
      }
      if (decorationColor) {
        style.textDecorationColor = decorationColor
      }
    }
  }
  if (marks.size || inherited.marks !== undefined || decoration !== undefined) {
    style.marks = [...marks]
  }
  const color = readColor(css.color ?? attribute(element, 'color'))
  const background = readColor(css['background-color'])
  if (color) {
    style.color = color
  }
  if (background) {
    style.background = background
  }
  const family = readFontFamily(css['font-family'])
  if (family) {
    style.fontFamily = family
  }
  const size = readLength(css['font-size'])
  if (size !== undefined && size >= 4 && size <= 300) {
    style.fontSize = size
  }
  for (const [property, target] of [
    ['letter-spacing', 'letterSpacing'],
    ['word-spacing', 'wordSpacing'],
  ] as const) {
    const spacing = css[property] === 'normal' ? 0 : readLength(css[property])
    if (spacing !== undefined && Math.abs(spacing) <= 100) {
      style[target] = spacing
    }
  }
  const lineHeight = css['line-height']
  if (lineHeight === 'normal') {
    style.lineHeight = 'normal'
    delete style.lineHeightPt
  } else if (lineHeight && /^(?:\d+(?:\.\d+)?|\.\d+)$/u.test(lineHeight)) {
    const factor = Number(lineHeight)
    if (factor >= 0.1 && factor <= 20) {
      style.lineHeight = factor
      delete style.lineHeightPt
    }
  } else {
    const height = readLength(lineHeight)
    if (height !== undefined && height >= 0.1 && height <= 1000) {
      style.lineHeightPt = height
      delete style.lineHeight
    }
  }
  let verticalAlign = readEnum(css['vertical-align'], [
    'baseline',
    'super',
    'sub',
  ] as const)
  if (!verticalAlign && element.tagName === 'sup') {
    verticalAlign = 'super'
  } else if (!verticalAlign && element.tagName === 'sub') {
    verticalAlign = 'sub'
  }
  if (verticalAlign) {
    style.verticalAlign = verticalAlign
  }
  const whiteSpace = readEnum(css['white-space'], [
    'normal',
    'nowrap',
    'pre',
    'pre-line',
    'pre-wrap',
    'break-spaces',
  ] as const)
  const wordBreak = readEnum(css['word-break'], [
    'normal',
    'break-all',
    'keep-all',
  ] as const)
  const overflowWrap = readEnum(css['overflow-wrap'], [
    'normal',
    'break-word',
    'anywhere',
  ] as const)
  const decorationStyle = readEnum(css['text-decoration-style'], [
    'solid',
    'double',
    'dotted',
    'dashed',
    'wavy',
  ] as const)
  const decorationColor = readColor(css['text-decoration-color'])
  if (whiteSpace) {
    style.whiteSpace = whiteSpace
  }
  if (wordBreak) {
    style.wordBreak = wordBreak
  }
  if (overflowWrap) {
    style.overflowWrap = overflowWrap
  }
  if (decorationStyle) {
    style.textDecorationStyle = decorationStyle
  }
  if (decorationColor) {
    style.textDecorationColor = decorationColor
  } else if (css['text-decoration-color'] === 'currentcolor') {
    delete style.textDecorationColor
  }
  return style
}

function readBlockStyle(
  css: Record<string, string>,
  textStyle: TextStyle,
  inherited?: RichTextBlockStyle,
): RichTextBlockStyle | undefined {
  const style: RichTextBlockStyle = { ...textStyle }
  const indent = readLength(css['text-indent'])
  if (indent !== undefined && Math.abs((indent * 25.4) / 72) <= 1000) {
    style.textIndent = (indent * 25.4) / 72
  } else if (inherited?.textIndent !== undefined) {
    style.textIndent = inherited.textIndent
  }
  return Object.keys(style).length ? style : undefined
}

function isSafeCssValue(value: string): boolean {
  return (
    value.length <= 500 &&
    !/[{};\\]/u.test(value) &&
    !Array.from(value).some((character) => {
      const code = character.charCodeAt(0)
      return code < 32 || code === 127
    }) &&
    !/(?:url|expression|var)\s*\(|javascript\s*:|\/\*/iu.test(value)
  )
}

function readFontFamily(value?: string): string | undefined {
  const first = value
    ?.split(',')[0]
    .trim()
    .replace(/^(['"])(.*)\1$/u, '$2')
  if (first && first.length <= 200 && /^[\p{L}\p{N}\s_-]+$/u.test(first)) {
    return first
  }
  return undefined
}

/** 物理长度统一归一为 pt。无单位仅接受 CSS 的零值。 */
function readLength(value?: string, maximum = 3000): number | undefined {
  const match = value?.match(/^(-?(?:\d+(?:\.\d+)?|\.\d+))(pt|px|mm|cm|in)?$/u)
  if (!match || (!match[2] && Number(match[1]) !== 0)) {
    return undefined
  }
  const factors: Record<string, number> = {
    cm: 720 / 25.4,
    in: 72,
    mm: 72 / 25.4,
    pt: 1,
    px: 0.75,
  }
  const result = Number(match[1]) * (factors[match[2] ?? 'pt'] ?? 1)
  if (Number.isFinite(result) && Math.abs(result) <= maximum) {
    return result
  }
  return undefined
}

function readEnum<T extends string>(
  value: string | undefined,
  values: readonly T[],
): T | undefined {
  return values.find((candidate) => candidate === value)
}

function readImageFit(value?: string): RichTextImage['objectFit'] | undefined {
  return readEnum(value, [
    'contain',
    'cover',
    'fill',
    'none',
    'scale-down',
  ] as const)
}

function readImagePosition(value?: string): [number, number] | undefined {
  const values = value?.trim().split(/\s+/u)
  if (!values || values.length < 1 || values.length > 2) {
    return undefined
  }
  if (values.length === 1) {
    if (values[0] === 'top' || values[0] === 'bottom') {
      values.unshift('center')
    } else {
      values.push('center')
    }
  } else if (
    values[0] === 'top' ||
    values[0] === 'bottom' ||
    values[1] === 'left' ||
    values[1] === 'right'
  ) {
    values.reverse()
  }
  const resolve = (token: string, axis: 'x' | 'y'): number | undefined => {
    if (token === 'center') {
      return 50
    }
    if (token === (axis === 'x' ? 'left' : 'top')) {
      return 0
    }
    if (token === (axis === 'x' ? 'right' : 'bottom')) {
      return 100
    }
    if (
      /^-?\d+(?:\.\d+)?%$/u.test(token) &&
      Math.abs(Number.parseFloat(token)) <= 10000
    ) {
      return Number.parseFloat(token)
    }
    return undefined
  }
  const x = resolve(values[0], 'x')
  const y = resolve(values[1], 'y')
  return x === undefined || y === undefined ? undefined : [x, y]
}

function readImageLength(
  value: string | undefined,
  allowPercent: boolean,
): `${number}%` | number | undefined {
  if (!value) {
    return undefined
  }
  if (
    allowPercent &&
    /^\d+(?:\.\d+)?%$/u.test(value) &&
    Number.parseFloat(value) <= 10000
  ) {
    return value as `${number}%`
  }
  const length = readLength(value, (100000 * 72) / 25.4)
  return length === undefined || length < 0 ? undefined : (length * 25.4) / 72
}

function readImageAttribute(value?: string): number | undefined {
  if (value && /^\d+(?:\.\d+)?$/u.test(value) && Number(value) <= 100000) {
    return (Number(value) * 25.4) / 96
  }
  return undefined
}

function readRichTextImage(element: HtmlElement): RichTextImage {
  const style = readDeclarations(element)
  return {
    alt: attribute(element, 'alt'),
    height:
      (readImageLength(style.height, false) as number | undefined) ??
      readImageAttribute(attribute(element, 'height')),
    maxHeight: readImageLength(style['max-height'], false) as
      number | undefined,
    maxWidth: readImageLength(style['max-width'], true),
    minHeight: readImageLength(style['min-height'], false) as
      number | undefined,
    minWidth: readImageLength(style['min-width'], true),
    objectFit: readImageFit(style['object-fit']),
    objectPosition: readImagePosition(style['object-position']),
    src: sanitizeRichTextImageSrc(attribute(element, 'src') ?? '') ?? '',
    type: 'image',
    width:
      readImageLength(style.width, true) ??
      readImageAttribute(attribute(element, 'width')),
  }
}
