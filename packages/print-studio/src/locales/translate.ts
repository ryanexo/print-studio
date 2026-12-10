import type { TranslationParameters } from './types'

import { trans as translate } from './runtime'

/** 按当前语言翻译 Print Studio 文案。 */
export function trans(
  key: string,
  parameters?: TranslationParameters | unknown[],
  fallback?: string,
): string {
  return translate(key, parameters, fallback)
}
