/** 检查文本的 UTF-8 字节预算，超限时提前返回。 */
export function exceedsByteLimit(text: string, limit: number): boolean {
  if (text.length > limit) return true
  if (text.length * 3 <= limit) return false
  let bytes = 0
  for (const character of text) {
    const unit = character.charCodeAt(0)
    if (unit <= 0x7f) bytes++
    else if (unit <= 0x7ff) bytes += 2
    else bytes += character.length === 2 ? 4 : 3
    if (bytes > limit) return true
  }
  return false
}
