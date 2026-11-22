import type { LocaleLoader, Translations } from '../types'

import { DEFAULT_LOCALE, defaultMessages } from '../runtime'
import { isTranslations, isValidLocale, mergeTranslations } from '../utils'

/**
 * 创建内置本地语言包加载器：从主包内置译文目录读取语言 JSON。
 *
 * 默认语言直接返回内置简体中文文案；其他语言按目录下的
 * `<命名空间>.json` 文件组成译文树。
 *
 * @example
 * ```ts
 * configureAppI18n({ loaders: [createLocalLocaleLoader()] })
 * ```
 */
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
        .map(async ([filename, load]) => {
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

/**
 * 创建远程语言包加载器：调用 `fetcher` 获取语言译文并校验结构。
 *
 * @param fetcher - 按语言代码请求译文的函数，返回译文树。
 * @throws Error 语言代码无效或返回结构非法时抛出。
 *
 * @example
 * ```ts
 * createRemoteLocaleLoader((locale) =>
 *   fetch(`/locales/${locale}.json`).then((response) => response.json()),
 * )
 * ```
 */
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
