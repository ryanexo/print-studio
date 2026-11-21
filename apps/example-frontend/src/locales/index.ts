import { createI18n } from 'vue-i18n'

import messages from './translations/zh-CN.json'

export type TranslationParameters = Record<string, unknown>

export const DEFAULT_LOCALE = 'zh-CN'

export const i18n = createI18n({
  legacy: false,
  locale: DEFAULT_LOCALE,
  messages: { [DEFAULT_LOCALE]: messages },
})

export function trans(
  key: string,
  parameters: TranslationParameters = {},
): string {
  return i18n.global.t(key, parameters)
}
