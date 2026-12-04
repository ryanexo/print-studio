import type { LocaleLoader } from '@/locales/types/service'
import type {
  TranslationRegistry,
  Translations,
  TranslationSource,
} from '@/locales/types/translations'

import { isTranslations, mergeTranslations } from '@/locales/utils'

const LOCAL_TRANSLATIONS_PATTERN =
  /^(?<locale>[A-Za-z0-9]{2,8}(?:-[A-Za-z0-9]+)*)\/(?<namespace>[\w-]+)\.json$/

async function loadTranslationsFromSource(
  source: TranslationSource | TranslationSource[],
): Promise<Translations> {
  const list = Array.isArray(source) ? source : [source]
  const result = await Promise.all(
    list.map((translationSource) => {
      if (typeof translationSource === 'function') {
        return translationSource()
      }
      return Promise.resolve(translationSource)
    }),
  )

  return mergeTranslations(result)
}

function createLocalTranslationRegistry(): TranslationRegistry {
  const files = import.meta.glob<unknown>('../translations/**/*.json', {
    import: 'default',
  })
  const importsCtx: TranslationRegistry = {}

  function convertToAsyncTranslations(
    ns: string,
    importFn: () => Promise<unknown>,
  ) {
    return async () => {
      const translations: Translations = {}
      const result = await importFn()
      if (isTranslations(result)) {
        translations[ns] = result
      }
      return translations
    }
  }

  Object.entries(files).forEach(([path, importFn]) => {
    const matches = path
      .substring('../translations/'.length)
      .match(LOCAL_TRANSLATIONS_PATTERN)
    const locale = matches?.groups?.locale
    const namespace = matches?.groups?.namespace
    if (locale && namespace) {
      if (!Array.isArray(importsCtx[locale])) {
        importsCtx[locale] = []
      }
      importsCtx[locale]?.push(convertToAsyncTranslations(namespace, importFn))
    }
  })

  return importsCtx
}

export function createLocalLocaleLoader(): LocaleLoader {
  const locales = createLocalTranslationRegistry()

  return async (locale) => {
    const source = locales[locale]
    if (!source) {
      throw new Error(`No locale messages found for ${locale}`)
    }
    return loadTranslationsFromSource(source)
  }
}
