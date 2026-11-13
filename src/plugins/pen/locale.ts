import { createPluginLocale } from '@/locales/plugin-locales'

import messages from './locales/zh-CN.json'

export const penLocale = createPluginLocale('print-studio:pen-tool', {
  'zh-CN': messages,
})

export function penTrans(key: keyof typeof messages): string {
  return penLocale.trans(key)
}
