/** 已有诊断消息格式可识别的分类。 */
export const diagnosticKinds = [
  'service',
  'connection',
  'pairing',
  'error',
  'other',
] as const

/** 按诊断记录的消息前缀分类，未知消息保持可见。 */
export function diagnosticKind(
  entry: string,
): (typeof diagnosticKinds)[number] {
  const message = entry.replace(/^\S+\s/, '')
  if (/^[^：:]*?(失败|错误)[：:]/.test(message)) {
    return 'error'
  }
  if (/^(配对成功|撤销信任)：/.test(message)) {
    return 'pairing'
  }
  if (/^(认证成功|网页连接|网页断开)：/.test(message)) {
    return 'connection'
  }
  if (/^服务(启动|监听)：/.test(message)) {
    return 'service'
  }
  return 'other'
}
