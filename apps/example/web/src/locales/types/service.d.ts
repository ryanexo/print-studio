export interface LocaleSetter {
  restoreLocale(fallback: string): Promise<boolean>
  setLocale(locale: string): Promise<boolean>
}

export type LocaleLoader = (locale: string) => Promise<Record<string, unknown>>
