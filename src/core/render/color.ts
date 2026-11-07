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

export function resolvePageBackground(value: string | undefined): string {
  if (value === undefined || isNoColor(value)) {
    return '#ffffff'
  }

  const normalized = value.trim()
  const hex = normalized.match(/^#([\da-f]{4}|[\da-f]{8})$/i)?.[1]
  let rgb: null | Rgb = parseHexColor(normalized)
  let alpha = 1

  if (hex) {
    const expanded =
      hex.length === 4
        ? [...hex].map((character) => character + character).join('')
        : hex
    rgb = parseHexColor(expanded.slice(0, 6))
    alpha = parseInt(expanded.slice(6), 16) / 255
  } else {
    const functional = normalized.match(/^rgba?\(([^)]+)\)$/i)
    if (functional) {
      const channels = functional[1].trim().split(/[\s,/]+/)
      if (
        channels.length < 3 ||
        channels.length > 4 ||
        channels.some((channel) => !/^[+-]?(?:\d*\.?\d+)%?$/.test(channel))
      ) {
        return normalized
      }

      const [red, green, blue] = channels.slice(0, 3).map((channel) => {
        const scale = channel.endsWith('%') ? 255 / 100 : 1
        return Math.max(0, Math.min(255, Number.parseFloat(channel) * scale))
      })
      rgb = { b: blue, g: green, r: red }
      if (channels[3] !== undefined) {
        const scale = channels[3].endsWith('%') ? 1 / 100 : 1
        alpha = Math.max(0, Math.min(1, Number.parseFloat(channels[3]) * scale))
      }
    }
  }

  if (!rgb) {
    return normalized
  }

  const channels = [rgb.r, rgb.g, rgb.b].map((channel) => {
    return Math.round(channel * alpha + 255 * (1 - alpha))
      .toString(16)
      .padStart(2, '0')
  })
  return `#${channels.join('')}`
}
