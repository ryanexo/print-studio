import type { ElementDefinition } from '../core/element-registry'
import type { DocumentParser } from '../parser/types'

import {
  cloneElementDefinition,
  ElementRegistry,
} from '../core/element-registry'
import { HtmlParser } from '../parser/html/html-parser'
import { PdfParser } from '../parser/pdf/pdf-parser'
import { ParserRegistry } from '../parser/types'

/** 构造工作区或打印器时预先注册的输出资源。 */
export interface PluginResources {
  /** 返回要注册的自定义元素定义列表。 */
  elements?(): ElementDefinition[]
  /** 返回要注册的自定义文档解析器列表。 */
  parsers?(): DocumentParser<unknown, unknown>[]
}

/** 注册表选项：声明构造工作区或打印器时叠加到内置实现之上的元素与解析器。 */
export interface RegistryOptions {
  /** 替换内置元素定义的完整清单；缺省为全部内置元素。 */
  builtinElements?: ElementDefinition[]
  /** 额外注册或覆盖同类型内置定义的元素定义。 */
  elements?: ElementDefinition[]
  /** 额外注册或覆盖同 id 内置实现的解析器。 */
  parsers?: DocumentParser<unknown, unknown>[]
  /** 插件提供的输出资源，先于 `elements` / `parsers` 注册。 */
  resources?: readonly PluginResources[]
}

/**
 * 构建元素与解析器注册表：先注册内置 HTML / PDF 解析器与内置元素，
 * 再依次叠加插件资源与显式传入的定义；同 `id` / 同类型后注册者覆盖先注册者。
 *
 * @returns 元素注册表 `elements` 与解析器注册表 `parsers`。
 */
export function createRegistries(options: RegistryOptions = {}) {
  const elements = new ElementRegistry()
  for (const definition of [
    ...(options.builtinElements ?? []),
    ...(options.resources?.flatMap((resource) => resource.elements?.() ?? []) ??
      []),
    ...(options.elements ?? []),
  ]) {
    elements.unregister(definition.type)
    // 浅克隆：注册表存引用，避免外部经 list() 修改时波及内置定义
    elements.register(cloneElementDefinition(definition))
  }
  const parsers = new ParserRegistry()
  parsers.register(new HtmlParser(elements))
  parsers.register(new PdfParser(elements))
  for (const parser of [
    ...(options.resources?.flatMap((resource) => resource.parsers?.() ?? []) ??
      []),
    ...(options.parsers ?? []),
  ]) {
    parsers.unregister(parser.id, parser.version)
    parsers.register(parser)
  }
  return {
    elements,
    parsers,
  }
}
