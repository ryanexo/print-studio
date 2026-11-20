import type { ElementDefinition } from '@/core/element-registry'
import type { PluginLocale } from '@/locales/plugin-locales'
import type { DocumentParser } from '@/parser/types'

import {
  cloneElementDefinition,
  ElementRegistry,
} from '@/core/element-registry'
import { registerPluginLocale } from '@/locales/plugin-locales'
import { HtmlParser } from '@/parser/html/html-parser'
import { PdfParser } from '@/parser/pdf/pdf-parser'
import { ParserRegistry } from '@/parser/types'

/** 构造工作区或打印器时预先注册的输出资源。 */
export interface PluginResources {
  elements?(): ElementDefinition[]
  locales?: readonly PluginLocale[]
  parsers?(): DocumentParser<unknown, unknown>[]
}

export interface RegistryOptions {
  builtinElements?: ElementDefinition[]
  elements?: ElementDefinition[]
  parsers?: DocumentParser<unknown, unknown>[]
  resources?: readonly PluginResources[]
}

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
    releaseResourceLocales: registerPluginResourceLocales(options.resources),
  }
}

function registerPluginResourceLocales(
  resources: readonly PluginResources[] = [],
): () => void {
  const releases: (() => void)[] = []
  try {
    for (const resource of resources) {
      for (const locale of resource.locales ?? []) {
        releases.push(registerPluginLocale(locale))
      }
    }
  } catch (error) {
    for (const release of releases.splice(0).reverse()) {
      release()
    }
    throw error
  }
  return () => {
    for (const release of releases.splice(0).reverse()) {
      release()
    }
  }
}
