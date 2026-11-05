import type { LocaleLoader, Translations } from '../types'

import { DEFAULT_LOCALE, defaultMessages } from '../runtime'
import { isTranslations, isValidLocale, mergeTranslations } from '../utils'

export function createLocalLocaleLoader(): LocaleLoader {
  const files = import.meta.glob<{ default: Translations }>([
    '../translations/**/*.json',
    '!../translations/zh-CN/*.json',
  ])

  return async function (locale) {
    if (!isValidLocale(locale)) {
      throw new Error(`Invalid locale: ${locale}`)
    }
    if (locale === DEFAULT_LOCALE) {
      return mergeTranslations([defaultMessages])
    }
    const prefix = `../translations/${locale}/`
    const messages = await Promise.all(
      Object.entries(files)
        .filter(([filename]) => filename.startsWith(prefix))
        .map(async function ([filename, load]) {
          const result = await load()
          if (!isTranslations(result.default)) {
            throw new Error(`Invalid translations: ${filename}`)
          }
          const namespace = filename.slice(prefix.length, -'.json'.length)
          return { [namespace]: result.default }
        }),
    )
    return mergeTranslations(messages)
  }
}

export function createRemoteLocaleLoader(
  fetcher: (locale: string) => Promise<unknown>,
): LocaleLoader {
  return async function (locale) {
    if (!isValidLocale(locale)) {
      throw new Error(`Invalid locale: ${locale}`)
    }
    const messages = await fetcher(locale)
    if (!isTranslations(messages)) {
      throw new Error(`Invalid remote translations: ${locale}`)
    }
    return messages
  }
}
