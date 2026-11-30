import type { ElementRegistry } from '../core/element-registry'

import { createBuiltinElementRegistry } from '../elements'
import { HtmlParser } from './html/html-parser'
import { PdfParser } from './pdf/pdf-parser'
import { ParserRegistry } from './types'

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
