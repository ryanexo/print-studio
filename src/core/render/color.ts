/**
 * 颜色工具：属性中统一存储 hex 字符串（#rrggbb），渲染时按需转换。
 */

export interface Rgb {
  b: number
  g: number
  r: number
}

/** 解析 #rgb / #rrggbb，无效返回 null（代表"无色/透明"） */
export function parseHexColor(value: unknown): null | Rgb {
  if (typeof value !== 'string') {
    return null
  }
  let hex = value.trim().replace(/^#/, '')
  if (hex.length === 3) {
    hex = hex
      .split('')
      .map((ch) => ch + ch)
      .join('')
  }
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) {
    return null
  }
  return {
    b: parseInt(hex.slice(4, 6), 16),
    g: parseInt(hex.slice(2, 4), 16),
    r: parseInt(hex.slice(0, 2), 16),
  }
}

/** "transparent" / 空串 / 无效值统一视为无色 */
export function isNoColor(value: unknown): boolean {
  if (typeof value !== 'string') {
    return true
  }
  const normalized = value.trim().toLowerCase()
  return (
    normalized === '' || normalized === 'transparent' || normalized === 'none'
  )
}

export function rgbToCss(rgb: Rgb): string {
  return `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`
}
