import { createI18n } from 'vue-i18n'

import zhCN from './zh-CN.json'

/** 桌面工作区的界面语言实例。 */
export const desktopI18n = createI18n({
  legacy: false,
  locale: 'zh-CN',
  messages: { 'zh-CN': zhCN },
})

/** 读取响应式桌面文案，可传入命名插值。 */
export function trans(
  key: string,
  values: Record<string, string> = {},
): string {
  return desktopI18n.global.t(key, values)
}
