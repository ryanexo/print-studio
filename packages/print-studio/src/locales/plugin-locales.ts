import type { TranslationParameters } from './runtime'
import type { Translations } from './types'

import { i18n, trans } from './runtime'
import { isTranslations, isValidLocale, mergeTranslations } from './utils'

/**
 * 插件命名空间语言包：由 {@link createPluginLocale} 创建，
 * 通过插件上下文的 `ctx.locales.register(resource)` 或 {@link registerPluginLocale} 注册。
 */
export interface PluginLocale {
  /** 插件标识，须与插件清单 ID 一致。 */
  readonly id: string
  /** 按语言代码索引的插件译文。 */
  readonly messages: Record<string, Translations>
  /** 翻译插件命名空间内的文案，参数含义与主包 {@link trans} 一致。 */
  trans(
    key: string,
    parameters?: TranslationParameters | unknown[],
    fallback?: string,
  ): string
}

interface LocaleRegistration {
  messages: Record<string, Translations>
}

interface LocaleScope {
  namespace: string
  previous: Map<string, string | Translations | undefined>
  registrations: LocaleRegistration[]
}

const scopes = new Map<string, LocaleScope>()

function localeNamespace(id: string): string {
  return `pluginLocale_${Array.from(id, (character) => {
    return character.codePointAt(0)?.toString(16)
  }).join('_')}`
}

/**
 * 创建插件命名空间语言包：译文按插件 ID 隔离在全局 i18n 的独立命名空间下。
 *
 * @param id - 插件标识，须与插件清单 ID 一致。
 * @param messages - 按语言代码索引的插件译文。
 * @throws Error `id` 为空白时抛出。
 *
 * @example
 * ```ts
 * const locale = createPluginLocale('my-company:example', {
 *   'zh-CN': zhCN,
 *   'en-US': enUS,
 * })
 * ```
 */
export function createPluginLocale(
  id: string,
  messages: Record<string, Translations>,
): PluginLocale {
  if (!id.trim()) {
    throw new Error('Plugin locale ID must not be empty')
  }

  const namespace = localeNamespace(id)
  return {
    id,
    messages,
    trans(key, parameters, fallback) {
      return trans(`${namespace}.${key}`, parameters, fallback)
    },
  }
}

function resolveMessages(scope: LocaleScope, locale: string) {
  for (const registration of [...scope.registrations].reverse()) {
    if (registration.messages[locale]) {
      return registration.messages[locale]
    }
  }
  return scope.previous.get(locale)
}

function refreshMessages(scope: LocaleScope, locale: string): void {
  const messages = { ...i18n.global.getLocaleMessage(locale) } as Translations
  const contribution = resolveMessages(scope, locale)
  if (contribution === undefined) {
    delete messages[scope.namespace]
  } else {
    messages[scope.namespace] = contribution
  }
  i18n.global.setLocaleMessage(locale, messages)
}

/**
 * 注册插件语言包，使插件译文参与全局语言状态；调用返回的函数可注销本次注册。
 *
 * 同一 `id` 存在多个注册时以最后注册的语言包为准；注销单个注册不影响同 `id` 的其他注册。
 *
 * @param resource - {@link createPluginLocale} 创建的语言包资源。
 * @returns 注销函数；重复调用为空操作。
 * @throws Error `id` 为空白、语言代码或译文结构非法时抛出。
 */
export function registerPluginLocale(resource: PluginLocale): () => void {
  const id = resource.id
  if (!id.trim()) {
    throw new Error('Plugin locale ID must not be empty')
  }

  const messages: Record<string, Translations> = {}
  for (const [locale, translations] of Object.entries(resource.messages)) {
    if (!isValidLocale(locale) || !isTranslations(translations)) {
      throw new Error(`Invalid plugin locale: ${resource.id}/${locale}`)
    }
    messages[locale] = mergeTranslations([translations])
  }

  let scope = scopes.get(id)
  if (!scope) {
    scope = {
      namespace: localeNamespace(id),
      previous: new Map(),
      registrations: [],
    }
    scopes.set(id, scope)
  }
  const registration = { messages }
  scope.registrations.push(registration)
  for (const locale of Object.keys(messages)) {
    if (!scope.previous.has(locale)) {
      const existing = i18n.global.getLocaleMessage(locale) as Translations
      scope.previous.set(locale, existing[scope.namespace])
    }
    refreshMessages(scope, locale)
  }

  const registeredScope = scope
  let active = true
  return () => {
    if (!active) {
      return
    }
    active = false
    const index = registeredScope.registrations.indexOf(registration)
    registeredScope.registrations.splice(index, 1)
    for (const locale of Object.keys(messages)) {
      refreshMessages(registeredScope, locale)
    }
    if (registeredScope.registrations.length === 0) {
      scopes.delete(id)
    }
  }
}

/** 宿主语言包重新加载时保留当前插件贡献。 */
export function withPluginLocaleMessages(
  locale: string,
  messages: Translations,
): Translations {
  const result = { ...messages }
  for (const scope of scopes.values()) {
    if (!scope.previous.has(locale)) {
      continue
    }
    scope.previous.set(locale, messages[scope.namespace])
    const contribution = resolveMessages(scope, locale)
    if (contribution !== undefined) {
      result[scope.namespace] = contribution
    }
  }
  return result
}
