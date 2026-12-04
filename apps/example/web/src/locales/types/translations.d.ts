export type Translations = Record<string, unknown>

export type TranslationSource = (() => Promise<Translations>) | Translations

export type TranslationRegistry = Record<string, TranslationSource[]>
