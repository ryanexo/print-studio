import type { ElementRegistry } from '../core/element-registry'

import { createBuiltinElementRegistry } from '../elements'
import { ParserRegistry } from './types'
import { HtmlParser } from './v1.0.0/html-parser'
import { PdfParser } from './v1.0.0/pdf-parser'

/** 创建绑定到指定元素注册表的内置解析器，供各输出入口统一装配。
 *
 * @example
 * ```ts
 * const { registry } = createBuiltinParserRegistry(elements)
 * const parser = registry.get('html')
 * ```
 */
export function createBuiltinParserRegistry(
  elements = createBuiltinElementRegistry(),
) {
  const html = new HtmlParser(elements)
  const pdf = new PdfParser(elements)
  const registry = new ParserRegistry()
  registry.register(html)
  registry.register(pdf)
  return { elements, html, pdf, registry }
}

const defaults = createBuiltinParserRegistry()

export const builtinHtmlParser = defaults.html
export const builtinPdfParser = defaults.pdf
export const parserRegistry = defaults.registry
export const parserElementRegistry: ElementRegistry = defaults.elements
