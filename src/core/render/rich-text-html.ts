import type { DefaultTreeAdapterTypes } from 'parse5'

import { parseFragment } from 'parse5'

import { trans } from '@/locales/runtime'

import type {
  RichTextAlignment,
  RichTextBlock,
  RichTextDocument,
  RichTextInlineNode,
  RichTextMark,
  RichTextText,
} from './rich-text'

import { DesignerException } from '../errors'
import { resolvePdfColor } from './color'

type HtmlNode = DefaultTreeAdapterTypes.ChildNode
type HtmlElement = DefaultTreeAdapterTypes.Element
type TextStyle = Omit<RichTextText, 'text' | 'type'>

const ignoredTags = new Set([
  'audio',
  'button',
  'embed',
  'iframe',
  'img',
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
  ): RichTextBlock[] {
    const result: RichTextBlock[] = []
    let pending: RichTextInlineNode[] = []

    function flush(): void {
      if (pending.some((node) => node.type !== 'text' || node.text.trim())) {
        result.push({ align, children: pending, type: 'paragraph' })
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
          type: 'heading',
        })
      } else {
        const children = blocks(node.childNodes, style, depth + 1, alignment)
        result.push(
          ...(children.length
            ? children
            : [{ children: [], type: 'paragraph' as const }]),
        )
      }
    }
    flush()
    return result
  }

  return { children: blocks(root.childNodes, {}, 0), type: 'doc' }
}

function attribute(element: HtmlElement, name: string): string | undefined {
  return element.attrs.find((item) => item.name === name)?.value
}

function readDeclarations(element: HtmlElement): Record<string, string> {
  return Object.fromEntries(
    (attribute(element, 'style') ?? '').split(';').flatMap((declaration) => {
      const separator = declaration.indexOf(':')
      if (separator < 0) {
        return []
      }
      return [
        [
          declaration.slice(0, separator).trim().toLowerCase(),
          declaration
            .slice(separator + 1)
            .trim()
            .toLowerCase(),
        ],
      ]
    }),
  )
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
  const marks = new Set(inherited.marks)
  const mark = tagMarks[element.tagName]
  if (mark) {
    marks.add(mark)
  }
  if (css['font-weight'] === 'bold' || Number(css['font-weight']) >= 600) {
    marks.add('bold')
  }
  if (css['font-style'] === 'italic') {
    marks.add('italic')
  }
  const decoration = css['text-decoration'] ?? css['text-decoration-line'] ?? ''
  if (decoration.includes('underline')) {
    marks.add('underline')
  }
  if (decoration.includes('line-through')) {
    marks.add('strike')
  }
  const color = readColor(css.color ?? attribute(element, 'color'))
  const background = readColor(css['background-color'] ?? css.background)
  const size = css['font-size']?.match(/^(\d+(?:\.\d+)?)(pt|px)$/u)
  const fontSize = size
    ? Number(size[1]) * (size[2] === 'px' ? 0.75 : 1)
    : undefined
  return {
    ...inherited,
    ...(marks.size ? { marks: [...marks] } : {}),
    ...(color ? { color } : {}),
    ...(background ? { background } : {}),
    ...(fontSize !== undefined && fontSize >= 4 && fontSize <= 300
      ? { fontSize }
      : {}),
  }
}
