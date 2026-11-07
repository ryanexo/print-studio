import { registerBuiltinElements } from '@/elements'

import { HtmlParser } from './html/html-parser'
import { PdfParser } from './pdf/pdf-parser'
import { ParserRegistry } from './types'

registerBuiltinElements()

export const builtinHtmlParser = new HtmlParser()
export const builtinPdfParser = new PdfParser()
export const parserRegistry = new ParserRegistry()

parserRegistry.register(builtinHtmlParser)
parserRegistry.register(builtinPdfParser)
