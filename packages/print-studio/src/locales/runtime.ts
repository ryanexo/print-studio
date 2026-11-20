import { createI18n } from 'vue-i18n'

import type { Translations } from './types'

import app from './translations/zh-CN/app.json'
import components from './translations/zh-CN/components.json'
import core from './translations/zh-CN/core.json'
import designer from './translations/zh-CN/designer.json'
import elements from './translations/zh-CN/elements.json'
import example from './translations/zh-CN/example.json'
import parser from './translations/zh-CN/parser.json'

export type TranslationParameters = Record<string, unknown>

export const DEFAULT_LOCALE = 'zh-CN'

export const defaultMessages = {
  app,
  components,
  core,
  designer,
  elements,
  example,
  parser,
}

export const i18n = createI18n({
  fallbackLocale: DEFAULT_LOCALE,
  fallbackWarn: import.meta.env.DEV,
  legacy: false,
  locale: DEFAULT_LOCALE,
  messages: { [DEFAULT_LOCALE]: defaultMessages } as Record<
    string,
    Translations
  >,
  missingWarn: import.meta.env.DEV,
})

export function trans(
  key: string,
  parameters: TranslationParameters | unknown[] = {},
  fallback?: string,
): string {
  if (Array.isArray(parameters)) {
    return fallback === undefined
      ? i18n.global.t(key, parameters)
      : i18n.global.t(key, parameters, fallback)
  }
  return fallback === undefined
    ? i18n.global.t(key, parameters)
    : i18n.global.t(key, parameters, fallback)
}
