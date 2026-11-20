import type { TranslationParameters } from './runtime'
import type { Translations } from './types'

import { i18n, trans } from './runtime'
import { isTranslations, isValidLocale, mergeTranslations } from './utils'

export interface PluginLocale {
  readonly id: string
  readonly messages: Record<string, Translations>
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
