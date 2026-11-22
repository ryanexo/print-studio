import type { Translations } from './types'

/** 判断值是否为格式合法的语言代码。 */
export function isValidLocale(locale: unknown): locale is string {
  return (
    typeof locale === 'string' &&
    /^[A-Za-z]{2,8}(?:-[A-Za-z0-9]+)*$/.test(locale)
  )
}

/** 判断值是否为结构合法的译文树。 */
export function isTranslations(value: unknown): value is Translations {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false
  }
  return Object.entries(value).every(([key, entry]) => {
    return (
      !['__proto__', 'constructor', 'prototype'].includes(key) &&
      (typeof entry === 'string' || isTranslations(entry))
    )
  })
}

/** 深度合并多个译文树，靠后的源覆盖靠前的同名 key。 */
export function mergeTranslations(sources: Translations[]): Translations {
  const result: Translations = {}
  for (const source of sources) {
    for (const [key, value] of Object.entries(source)) {
      if (['__proto__', 'constructor', 'prototype'].includes(key)) {
        continue
      }
      if (typeof value === 'string') {
        result[key] = value
      } else {
        const existing = result[key]
        result[key] = mergeTranslations([
          typeof existing === 'object' ? existing : {},
          value,
        ])
      }
    }
  }
  return result
}

/** 判断译文树中是否存在至少一条文案字符串。 */
export function hasTranslationMessages(messages: Translations): boolean {
  return Object.values(messages).some((message) => {
    return typeof message === 'string' || hasTranslationMessages(message)
  })
}
