import type { Composer } from 'vue-i18n'

import { createI18n } from 'vue-i18n'

import type { LocaleLoader } from '@/locales/types/service'

import { useLocaleSetter } from '@/locales/adapters/locale-loader-service'
import { createLocalLocaleLoader } from '@/locales/adapters/locale-loaders'

export const DEFAULT_LOCALE = 'zh-CN'

function createAppI18n(...loaders: LocaleLoader[]) {
  const i18n = createI18n({
    fallbackLocale: DEFAULT_LOCALE,
    fallbackWarn: import.meta.env.DEV,
    legacy: false,
    locale: DEFAULT_LOCALE,
    missingWarn: import.meta.env.DEV,
  })

  const setter = useLocaleSetter(
    i18n.global,
    ...(loaders.length > 0 ? loaders : [createLocalLocaleLoader()]),
  )

  const setLocale = (locale: string) => setter.setLocale(locale)
  const restoreLocale = (fallback: string) => setter.restoreLocale(fallback)

  return { i18n, restoreLocale, setLocale }
}

export const { i18n, restoreLocale, setLocale } = createAppI18n()
export { createLocalLocaleLoader } from '@/locales/adapters/locale-loaders'
export const trans: Composer['t'] = i18n.global.t.bind(i18n.global)
