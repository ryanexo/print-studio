import type { ErrorRuntime } from '@/components/error-fallback/core'
import type { DesignerOptions, PreferenceStorage } from '@/designer-types'

import { applyLocale, registerLocaleMessages, restoreLocale } from './index'
import { i18n } from './runtime'

const LOCALE_KEY = 'print-studio.locale'

export function createDesignerLocale(
  preferences: PreferenceStorage,
  errors: ErrorRuntime,
  options: Pick<DesignerOptions, 'locale' | 'localeMessages'> = {},
) {
  const lifetime = new AbortController()
  const releaseMessages = options.localeMessages
    ? registerLocaleMessages(options.localeMessages)
    : undefined

  const localeOptions = {
    onError(error: unknown) {
      void errors.capture(error, { source: 'designer.locale' })
    },
    storage: {
      get: () => preferences.get(LOCALE_KEY),
      set: (locale: string) => preferences.set(LOCALE_KEY, locale),
    },
  }
  let initialLocale = options.locale

  return {
    dispose() {
      lifetime.abort()
      releaseMessages?.()
    },
    async initialize(signal?: AbortSignal): Promise<void> {
      const operation = {
        ...localeOptions,
        signal: signal
          ? AbortSignal.any([signal, lifetime.signal])
          : lifetime.signal,
      }
      if (initialLocale !== undefined) {
        await applyLocale(initialLocale, operation)
        if (!operation.signal.aborted) {
          initialLocale = undefined
        }
      } else {
        await restoreLocale(i18n.global.locale.value, operation)
      }
    },
    set(locale: string): Promise<boolean> {
      initialLocale = undefined
      return applyLocale(locale, { ...localeOptions, signal: lifetime.signal })
    },
  }
}
