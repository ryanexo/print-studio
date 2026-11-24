import { createI18n } from 'vue-i18n'

import type { Translations } from './types'

import app from './translations/zh-CN/app.json'
import client from './translations/zh-CN/client.json'
import components from './translations/zh-CN/components.json'
import core from './translations/zh-CN/core.json'
import designer from './translations/zh-CN/designer.json'
import elements from './translations/zh-CN/elements.json'
import parser from './translations/zh-CN/parser.json'

/** trans 插值参数：命名插值的键值对象或位置插值的参数数组。 */
export type TranslationParameters = Record<string, unknown>

/** 默认语言代码（简体中文）。 */
export const DEFAULT_LOCALE = 'zh-CN'

/** 内置简体中文基础语言包，按命名空间拆分。 */
export const defaultMessages = {
  app,
  client,
  components,
  core,
  designer,
  elements,
  parser,
}

/**
 * 全局唯一的 vue-i18n 实例，主包所有译文共享；可独立于 Vue 应用挂载使用。
 * 文案读取统一通过 {@link trans}。
 */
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

/**
 * 翻译主包文案，基于全局唯一的 vue-i18n 实例。
 *
 * @param key - 译文键，按命名空间分段，如 `'core.hiprint.invalidJson'`。
 * @param parameters - 插值参数：键值对象或位置参数数组。
 * @param fallback - 译文缺失时的回退文案。
 * @returns 当前语言的译文。
 *
 * @example
 * ```ts
 * trans('core.hiprint.invalidJson')
 * trans('core.hiprint.unsupportedElement', { type: 'signature' })
 * ```
 */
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
