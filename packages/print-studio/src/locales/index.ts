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

/** 应用级国际化配置项，通过 {@link configureAppI18n} 传入。 */
export interface AppI18nOptions {
  /** 语言包加载器列表；缺省使用内置本地加载器。 */
  loaders?: LocaleLoader[]
  /** 加载或切换语言出错时的回调；缺省时错误直接抛出。 */
  onError?: (error: unknown) => void
  /** 语言持久化存储，供 {@link restoreLocale} 读取；缺省不持久化。 */
  storage?: LocaleStorage
}

/** 单次语言切换或恢复操作使用的错误回调与持久化存储选项。 */
type LocaleOperationOptions = Pick<AppI18nOptions, 'onError' | 'storage'>

/** 单次语言包加载的结果：合并后的译文与各加载器的失败原因。 */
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
const baseMessages = new Map<string, Translations>([
  [DEFAULT_LOCALE, defaultMessages],
])
const registrations: Record<string, Translations>[] = []

/** 合并基础译文与全部已注册语言包贡献。 */
function composeMessages(locale: string, base: Translations): Translations {
  return mergeTranslations([
    base,
    ...registrations.flatMap((registration) => {
      return registration[locale] ? [registration[locale]] : []
    }),
  ])
}

/** 重新合成指定语言的译文（含插件贡献）并写入全局 i18n 实例。 */
function refreshRegisteredMessages(locales: string[]): void {
  for (const locale of locales) {
    const base =
      baseMessages.get(locale) ??
      (locale === DEFAULT_LOCALE ? defaultMessages : {})
    i18n.global.setLocaleMessage(
      locale,
      withPluginLocaleMessages(locale, composeMessages(locale, base)),
    )
  }
}

/**
 * 配置应用级国际化：语言包加载器、语言持久化存储与错误回调。
 *
 * 可重复调用，按传入的字段增量更新；重新传入 `loaders` 时重置已加载语言并按新加载器重新加载。
 *
 * @example
 * ```ts
 * import { configureAppI18n, createRemoteLocaleLoader } from '@printstack/print-studio'
 *
 * configureAppI18n({
 *   loaders: [
 *     createRemoteLocaleLoader((locale) =>
 *       fetch(`/locales/${locale}.json`).then((response) => response.json()),
 *     ),
 *   ],
 *   storage: localStorage,
 *   onError: console.error,
 * })
 * ```
 */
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
      baseMessages.set(DEFAULT_LOCALE, defaultMessages)
      refreshRegisteredMessages([DEFAULT_LOCALE])
      loaded.add(DEFAULT_LOCALE)
    }
  }
}

/**
 * 注册全局语言包，供所有设计器与打印器实例共享；同一 key 以最后注册的贡献为准。
 *
 * @param packs - 按语言代码索引的语言包。
 * @returns 移除本次注册的函数；重复调用为空操作。
 * @throws Error 语言代码或译文结构非法时抛出。
 *
 * @example
 * ```ts
 * const unregister = registerLocaleMessages({
 *   'en-US': { app: { app: { browserTitle: 'Print Studio' } } },
 * })
 * await setLocale('en-US')
 * unregister()
 * ```
 */
export function registerLocaleMessages(
  packs: Record<string, Translations>,
): () => void {
  const entries = Object.entries(packs)
  const registration: Record<string, Translations> = {}
  for (const [locale, messages] of entries) {
    if (!isValidLocale(locale) || !isTranslations(messages)) {
      throw new Error(`Invalid locale messages: ${locale}`)
    }
    registration[locale] = mergeTranslations([messages])
  }
  registrations.push(registration)
  const locales = Object.keys(registration)
  refreshRegisteredMessages(locales)
  let active = true
  return () => {
    if (!active) {
      return
    }
    active = false
    registrations.splice(registrations.indexOf(registration), 1)
    refreshRegisteredMessages(locales)
  }
}

/** 报告失败集合：配置了回调时逐项上报，否则抛出首个错误或 AggregateError。 */
function reportFailures(
  failures: unknown[],
  onError: AppI18nOptions['onError'],
): void {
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

/** 并发调用所有加载器获取语言包，合并成功译文并收集失败；同一语言共享进行中的请求。 */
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

/** 加载并应用目标语言；失败时回退默认语言，被并发请求覆盖时返回 false。 */
async function applyLocale(
  locale: string,
  options: LocaleOperationOptions = { onError, storage },
): Promise<boolean> {
  const currentRequest = ++requestId
  let target = locale
  let success = true
  const failures: unknown[] = []
  try {
    if (!isValidLocale(locale)) {
      throw new Error(`Invalid locale: ${locale}`)
    }
    if (
      !loaded.has(locale) ||
      !hasTranslationMessages(i18n.global.getLocaleMessage(locale))
    ) {
      loaded.delete(locale)
      const result = await load(locale)
      if (currentRequest !== requestId) {
        return false
      }
      const base =
        locale === DEFAULT_LOCALE
          ? mergeTranslations([defaultMessages, result.messages])
          : result.messages
      const messages = withPluginLocaleMessages(
        locale,
        composeMessages(locale, base),
      )
      if (!hasTranslationMessages(messages)) {
        if (result.failures.length === 1) {
          throw result.failures[0]
        }
        if (result.failures.length > 1) {
          throw new AggregateError(
            result.failures,
            `Failed to load locale: ${locale}`,
          )
        }
        throw new Error(`No locale messages found for ${locale}`)
      }
      baseMessages.set(locale, base)
      i18n.global.setLocaleMessage(locale, messages)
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
  try {
    options.storage?.set(target)
  } catch (error) {
    failures.push(error)
  }
  await nextTick()
  reportFailures(failures, options.onError)
  return success
}

/**
 * 切换全局语言，按需通过加载器获取语言包并写入全局 i18n 实例。
 *
 * 并发切换时最后一次请求生效，被覆盖的调用返回 `false`；
 * 切换失败或目标语言无任何可用译文时回退到默认语言。
 *
 * @param locale - 目标语言代码，如 `'en-US'`。
 * @returns 是否成功切换到目标语言。
 */
export function setLocale(locale: string): Promise<boolean> {
  return applyLocale(locale)
}

/**
 * 从语言存储恢复上次使用的语言；无存储记录或值非法时使用回退语言。
 *
 * @param fallback - 回退语言；缺省为默认语言。
 * @returns 是否成功切换到目标语言。
 */
export async function restoreLocale(
  fallback = DEFAULT_LOCALE,
): Promise<boolean> {
  const options: LocaleOperationOptions = { onError, storage }

  let stored: unknown
  try {
    stored = options.storage?.get()
  } catch (error) {
    reportFailures([error], options.onError)
  }
  return applyLocale(isValidLocale(stored) ? stored : fallback, options)
}

export {
  createLocalLocaleLoader,
  createRemoteLocaleLoader,
} from './adapters/locale-loaders'
export { DEFAULT_LOCALE, i18n, trans } from './runtime'
