import { createPluginLocale } from '@printstack/print-studio'

import messages from './translations/zh-CN.json'

export const locale = createPluginLocale('saas:services', { 'zh-CN': messages })

export function transSaas(key: keyof typeof messages.services): string {
  return locale.trans(`services.${key}`, undefined, messages.services[key])
}
