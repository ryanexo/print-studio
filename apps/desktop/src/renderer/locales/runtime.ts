import { createI18n } from 'vue-i18n'

type LocaleMessage = Record<string, Record<string, unknown> | string>
type LocaleMessages = Record<string, Record<string, unknown>>

const localeFiles = import.meta.glob<LocaleMessage>('./*/**/*.json', {
  eager: true,
  import: 'default',
})

const messages = Object.entries(localeFiles).reduce<LocaleMessages>(
  (locales, [filePath, message]) => {
    const match = filePath.match(/^\.\/([^/]+)\/([^/]+)\.json$/)
    if (!match) {
      return locales
    }
    const [, locale, pathNamespace] = match
    const localeMessages = (locales[locale] ??= {})
    localeMessages[pathNamespace] = message
    return locales
  },
  {},
)

/** 桌面工作区的界面语言实例。 */
export const desktopI18n = createI18n({
  legacy: false,
  locale: 'zh-CN',
  messages: messages as Parameters<typeof createI18n>[0]['messages'],
})

/** 读取响应式桌面文案，可传入命名插值。 */
export function trans(
  key: string,
  values: Record<string, string> = {},
): string {
  return desktopI18n.global.t(key, values)
}
