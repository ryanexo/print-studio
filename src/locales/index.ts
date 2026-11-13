import { nextTick } from 'vue'

import type { LocaleLoader, LocaleStorage, Translations } from './types'

import { createLocalLocaleLoader } from './adapters/locale-loaders'
import { withPluginLocaleMessages } from './plugin-locales'
import { DEFAULT_LOCALE, defaultMessages, i18n } from './runtime'
import {
  hasTranslationMessages,
  isTranslations,
  isValidLocale,
  mergeTranslations,
} from './utils'

export interface AppI18nOptions {
  loaders?: LocaleLoader[]
  onError?: (error: unknown) => void
  storage?: LocaleStorage
}

interface LocaleLoadResult {
  failures: unknown[]
  messages: Translations
}

let storage: LocaleStorage | undefined
let onError: AppI18nOptions['onError']
let loaders = [createLocalLocaleLoader()]
let requestId = 0
const loaded = new Set([DEFAULT_LOCALE])
const pending = new Map<string, Promise<LocaleLoadResult>>()

export function configureAppI18n(options: AppI18nOptions): void {
  if ('storage' in options) {
    storage = options.storage
  }
  if ('onError' in options) {
    onError = options.onError
  }
  if ('loaders' in options) {
    requestId++
    loaders = options.loaders
      ? [...options.loaders]
      : [createLocalLocaleLoader()]
    loaded.clear()
    pending.clear()
    if (!options.loaders) {
      loaded.add(DEFAULT_LOCALE)
    }
  }
}

function reportFailures(failures: unknown[]): void {
  if (onError) {
    for (const error of failures) {
      onError(error)
    }
    return
  }
  if (failures.length === 1) {
    throw failures[0]
  }
  if (failures.length > 1) {
    throw new AggregateError(failures, 'Locale operation failed')
  }
}

function load(locale: string): Promise<LocaleLoadResult> {
  const existing = pending.get(locale)
  if (existing) {
    return existing
  }

  const task = Promise.allSettled(
    loaders.map(async (loader) => {
      const messages = await loader(locale)
      if (!isTranslations(messages)) {
        throw new Error(`Invalid translations: ${locale}`)
      }
      return messages
    }),
  )
    .then((results) => {
      const sources: Translations[] = []
      const failures: unknown[] = []
      for (const result of results) {
        if (result.status === 'fulfilled') {
          sources.push(result.value)
        } else {
          failures.push(result.reason)
        }
      }

      const messages = mergeTranslations(sources)
      if (!hasTranslationMessages(messages)) {
        if (failures.length === 1) {
          throw failures[0]
        }
        if (failures.length > 1) {
          throw new AggregateError(failures, `Failed to load locale: ${locale}`)
        }
        throw new Error(`No locale messages found for ${locale}`)
      }
      return { failures, messages }
    })
    .finally(() => {
      if (pending.get(locale) === task) {
        pending.delete(locale)
      }
    })
  pending.set(locale, task)
  return task
}

export async function setLocale(locale: string): Promise<boolean> {
  const currentRequest = ++requestId
  let target = locale
  let success = true
  const failures: unknown[] = []
  try {
    if (!isValidLocale(locale)) {
      throw new Error(`Invalid locale: ${locale}`)
    }
    if (!loaded.has(locale)) {
      const result = await load(locale)
      if (currentRequest !== requestId) {
        return false
      }
      i18n.global.setLocaleMessage(
        locale,
        withPluginLocaleMessages(
          locale,
          locale === DEFAULT_LOCALE
            ? mergeTranslations([defaultMessages, result.messages])
            : result.messages,
        ),
      )
      failures.push(...result.failures)
      if (result.failures.length === 0) {
        loaded.add(locale)
      }
    }
  } catch (error) {
    if (currentRequest !== requestId) {
      return false
    }
    target = DEFAULT_LOCALE
    success = false
    failures.push(error)
  }
  if (currentRequest !== requestId) {
    return false
  }

  i18n.global.locale.value = target
  if (typeof document !== 'undefined') {
    document.documentElement.lang = target
  }
  try {
    storage?.set(target)
  } catch (error) {
    failures.push(error)
  }
  await nextTick()
  reportFailures(failures)
  return success
}

export async function restoreLocale(
  fallback = DEFAULT_LOCALE,
): Promise<boolean> {
  let stored: unknown
  try {
    stored = storage?.get()
  } catch (error) {
    reportFailures([error])
  }
  return setLocale(isValidLocale(stored) ? stored : fallback)
}

export {
  createLocalLocaleLoader,
  createRemoteLocaleLoader,
} from './adapters/locale-loaders'
export { DEFAULT_LOCALE, i18n, trans } from './runtime'
