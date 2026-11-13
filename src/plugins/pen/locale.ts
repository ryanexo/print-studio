import { trans } from '@/locales/runtime'
import messages from '@/locales/translations/zh-CN/plugins.json'

export function penTrans(key: keyof typeof messages.pen): string {
  return trans(`plugins.pen.${key}`)
}
