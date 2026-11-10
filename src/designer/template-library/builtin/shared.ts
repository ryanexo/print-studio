import type { ElementRegistry } from '@/core/element-registry'
import type {
  ElementNode,
  HorizontalAlign, VerticalAlign
} from '@/core/types'

import {
  createDocumentVariablePath,
  serializeBindingVariable,
} from '@/core/binding-expression'
import { createElement } from '@/core/document-model'

/** 内置模板默认正文字色 */
export const BUILTIN_INK = '#111111'

/**
 * $document.now 日期变量表达式，如「{{ $document.now | date:yyyy年MM月dd日 }}」。
 * 模板日期一律使用文档内置变量，不硬编码具体时间。
 */
export function dateNowVariable(pattern: string): string {
  return serializeBindingVariable({
    args: [pattern],
    formatter: 'date',
    path: createDocumentVariablePath('now'),
  })
}

/** $document.pageNumber / $document.pageCount 页码变量表达式 */
export function documentPageVariable(name: 'pageCount' | 'pageNumber'): string {
  return serializeBindingVariable({
    args: [],
    path: createDocumentVariablePath(name),
  })
}

export interface BuiltinTextOptions {
  align?: HorizontalAlign
  bold?: boolean
  color?: string
  elements: ElementRegistry
  fontFamily?: string
  fontSize?: number
  height: number
  letterSpacing?: number
  lineHeight?: number
  name: string
  text: string
  vAlign?: VerticalAlign
  width: number
  x: number
  y: number
}

/** 内置模板文本元素：统一默认样式，模板间只声明差异项 */
export function buildText(options: BuiltinTextOptions): ElementNode {
  return createElement(
    'text',
    {
      height: options.height,
      name: options.name,
      props: {
        autoHeight: false,
        background: 'transparent',
        color: options.color ?? BUILTIN_INK,
        fontFamily: options.fontFamily ?? 'Microsoft YaHei',
        fontSize: options.fontSize ?? 9,
        fontStyle: 'normal',
        fontWeight: options.bold ? '700' : '400',
        letterSpacing: options.letterSpacing ?? 0,
        lineHeight: options.lineHeight ?? 1.5,
        padding: 0,
        text: options.text,
        textAlign: options.align ?? 'left',
        textDecoration: 'none',
        verticalAlign: options.vAlign ?? 'middle',
      },
      width: options.width,
      x: options.x,
      y: options.y,
    },
    options.elements,
  )
}

/** 单据黑色细边框：内线 0.2、外框 0.3，全模式（横竖内线都画） */
export function documentBorders(color = '#333333'): {
  inner: { color: string; style: 'solid'; width: number }
  mode: 'all'
  outer: { color: string; style: 'solid'; width: number }
} {
  return {
    inner: { color, style: 'solid', width: 0.2 },
    mode: 'all',
    outer: { color, style: 'solid', width: 0.3 },
  }
}
