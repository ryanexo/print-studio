import type { ElementDefinition } from '@/core/element-registry'
import type { DocumentParser } from '@/parser/types'

import { ElementRegistry } from '@/core/element-registry'
import { HtmlParser } from '@/parser/html/html-parser'
import { PdfParser } from '@/parser/pdf/pdf-parser'
import { ParserRegistry } from '@/parser/types'

export interface RegistryOptions {
  builtinElements?: ElementDefinition[]
  elements?: ElementDefinition[]
  parsers?: DocumentParser<unknown, unknown>[]
}

export function createRegistries(options: RegistryOptions = {}) {
  const elements = new ElementRegistry()
  for (const definition of [
    ...(options.builtinElements ?? []),
    ...(options.elements ?? []),
  ]) {
    elements.unregister(definition.type)
    // 浅克隆：注册表存引用，避免外部经 list() 修改时波及内置定义
    elements.register({ ...definition })
  }
  const parsers = new ParserRegistry()
  parsers.register(new HtmlParser(elements))
  parsers.register(new PdfParser(elements))
  for (const parser of options.parsers ?? []) {
    parsers.unregister(parser.id, parser.version)
    parsers.register(parser)
  }
  return { elements, parsers }
}
