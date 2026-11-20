export interface Translations {
  [key: string]: string | Translations
}

export type LocaleLoader = (locale: string) => Promise<Translations>

export interface LocaleStorage {
  get(): null | string
  set(locale: string): void
}
