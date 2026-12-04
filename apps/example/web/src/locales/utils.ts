import type { Translations } from '@/locales/types/translations'

const LOCALE_PATTERN = /^[A-Za-z0-9]{2,8}(?:-[A-Za-z0-9]+)*$/

export function isPlainObject(
  value: unknown,
): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function isTranslations(value: unknown): value is Translations {
  return isPlainObject(value)
}

export function isValidLocale(locale: unknown): locale is string {
  return typeof locale === 'string' && LOCALE_PATTERN.test(locale)
}

export function isEmptyTranslations(translations: Translations): boolean {
  return Object.keys(translations).length === 0
}

function mergeInto(target: Translations, source: Translations): void {
  for (const [key, value] of Object.entries(source)) {
    if (isPlainObject(value)) {
      if (!isPlainObject(target[key])) {
        target[key] = {}
      }
      mergeInto(target[key] as Translations, value)
      continue
    }
    target[key] = value
  }
}

export function mergeTranslations(sources: Translations[]): Translations {
  const translations: Translations = {}
  sources.forEach((source) => {
    if (isTranslations(source)) {
      mergeInto(translations, source)
    }
  })
  return translations
}
