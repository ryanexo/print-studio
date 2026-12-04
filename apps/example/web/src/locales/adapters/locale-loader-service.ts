import type { Composer } from 'vue-i18n'

import { nextTick } from 'vue'

import type { LocaleLoader, LocaleSetter } from '@/locales/types/service'
import type { Translations } from '@/locales/types/translations'

import { storage } from '@/core/storage'
import { STORAGE_LOCALE_KEY } from '@/core/storage/constants'
import {
  isEmptyTranslations,
  isValidLocale,
  mergeTranslations,
} from '@/locales/utils'

export function useLocaleSetter(
  composer: Composer,
  ...loaders: LocaleLoader[]
): LocaleSetter {
  const loaded = new Set<string>()
  const pending = new Map<string, Promise<Translations>>()
  let latestRequestId = 0

  const loadLocaleMessages = (locale: string) => {
    const inFlight = pending.get(locale)
    if (inFlight) {
      return inFlight
    }

    const task = Promise.allSettled(loaders.map((loader) => loader(locale)))
      .then((results) => {
        const translations = mergeTranslations(
          results.flatMap((result) =>
            result.status === 'fulfilled' ? [result.value] : [],
          ),
        )
        if (isEmptyTranslations(translations)) {
          const errors = results
            .filter(
              (result): result is PromiseRejectedResult =>
                result.status === 'rejected',
            )
            .map((result) => result.reason)
          throw new Error(
            `No locale messages found for "${locale}"`,
            errors.length > 0 ? { cause: errors } : undefined,
          )
        }
        return translations
      })
      .finally(() => {
        pending.delete(locale)
      })

    pending.set(locale, task)
    return task
  }

  const getFallbackLocale = () => {
    const fallback = composer.fallbackLocale.value
    return typeof fallback === 'string' && isValidLocale(fallback)
      ? fallback
      : undefined
  }

  const activateLocale = async (locale: string, requestId: number) => {
    if (!loaded.has(locale)) {
      const messages = await loadLocaleMessages(locale)
      composer.setLocaleMessage(locale, messages)
      loaded.add(locale)
    }

    if (requestId !== latestRequestId) {
      return false
    }

    composer.locale.value = locale
    storage.set(STORAGE_LOCALE_KEY, locale)
    await nextTick()
    return requestId === latestRequestId
  }

  const setLocale: LocaleSetter['setLocale'] = async (locale) => {
    const requestId = ++latestRequestId

    if (!isValidLocale(locale)) {
      console.warn(`[i18n] Invalid locale tag "${String(locale)}"`)
      const fallback = getFallbackLocale()
      if (!fallback) {
        return false
      }
      try {
        await activateLocale(fallback, requestId)
      } catch (fallbackError) {
        console.error(
          `[i18n] Failed to load fallback locale "${fallback}"`,
          fallbackError,
        )
      }
      return false
    }

    try {
      return await activateLocale(locale, requestId)
    } catch (error) {
      console.error(`[i18n] Failed to load locale "${locale}"`, error)

      if (requestId !== latestRequestId) {
        return false
      }

      const fallback = getFallbackLocale()
      if (!fallback || fallback === locale) {
        return false
      }
      try {
        await activateLocale(fallback, requestId)
      } catch (fallbackError) {
        console.error(
          `[i18n] Failed to load fallback locale "${fallback}"`,
          fallbackError,
        )
      }
      return false
    }
  }

  const restoreLocale: LocaleSetter['restoreLocale'] = async (fallback) => {
    let stored: unknown
    try {
      stored = storage.get(STORAGE_LOCALE_KEY)
    } catch (error) {
      console.error('[i18n] Failed to read locale from storage', error)
    }

    if (isValidLocale(stored) && stored !== fallback) {
      const restored = await setLocale(stored)
      if (restored) {
        return true
      }
      if (getFallbackLocale() === fallback) {
        return false
      }
    }

    return setLocale(fallback)
  }

  return { restoreLocale, setLocale }
}
