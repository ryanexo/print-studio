/**
 * HTML 生成工具。解析器输出的 HTML 会被浏览器解析，也可能被 PDF 解析器
 * 以 XML 方式（foreignObject）再次解析，因此所有用户输入必须转义，
 * 所有标签必须自闭合或显式闭合。
 */

/** 转义 HTML 特殊字符（`& < > " '`）；`null` / `undefined` 输出为空字符串。 */
export function escapeHtml(value: unknown): string {
  const text = value == null ? '' : String(value)
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

/** 多行文本：先转义，再把换行变成 <br />（配合 white-space 处理空格） */
export function escapeMultiline(value: unknown): string {
  return escapeHtml(value).replaceAll('\n', '<br />')
}

/** 将样式对象序列化为 `key: value; ...` 形式的内联样式字符串；跳过空值。 */
export function styleToString(
  style: Record<string, number | string | undefined>,
): string {
  const parts: string[] = []
  for (const [key, value] of Object.entries(style)) {
    if (value === undefined || value === null || value === '') {
      continue
    }
    // 输出会放进 style="..." 属性，值中的双引号必须转义，
    // 否则（如 font-family: "Microsoft YaHei"）会提前终止属性、丢弃后续样式
    const safeValue = String(value).replaceAll('"', '&quot;')
    parts.push(`${kebabCase(key)}: ${safeValue}`)
  }
  return parts.join('; ')
}

function kebabCase(key: string): string {
  return key.replace(/[A-Z]/g, (ch) => `-${ch.toLowerCase()}`)
}

/** 数字转毫米字符串（保留两位小数，去掉多余 0） */
export function mm(value: number): string {
  return `${Math.round(value * 100) / 100}mm`
}
