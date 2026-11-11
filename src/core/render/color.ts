/**
 * 颜色工具：属性中统一存储 hex 字符串（#rrggbb），渲染时按需转换。
 */

export interface Rgb {
  b: number
  g: number
  r: number
}

export interface Rgba extends Rgb {
  alpha: number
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

export function parseCssColor(value: unknown): null | Rgba {
  if (typeof value !== 'string') {
    return null
  }
  const normalized = value.trim()
  const hex = normalized.match(/^#([\da-f]{3,8})$/i)?.[1]
  if (hex) {
    const expanded =
      hex.length === 3 || hex.length === 4
        ? [...hex].map((character) => character + character).join('')
        : hex
    if (expanded.length !== 6 && expanded.length !== 8) {
      return null
    }
    const rgb = parseHexColor(expanded.slice(0, 6))
    if (!rgb) {
      return null
    }
    return {
      ...rgb,
      alpha: expanded.length === 8 ? parseInt(expanded.slice(6), 16) / 255 : 1,
    }
  }
  const functional = normalized.match(/^rgba?\(([^)]+)\)$/i)
  if (!functional) {
    return null
  }
  const channels = functional[1].trim().split(/[\s,/]+/)
  if (
    channels.length < 3 ||
    channels.length > 4 ||
    channels.some((channel) => !/^[+-]?(?:\d*\.?\d+)%?$/.test(channel))
  ) {
    return null
  }
  const values = channels.slice(0, 3).map((channel) => {
    const scale = channel.endsWith('%') ? 255 / 100 : 1
    return Math.max(0, Math.min(255, Number.parseFloat(channel) * scale))
  })
  if (values.some((value) => !Number.isFinite(value))) {
    return null
  }
  const alphaChannel = channels[3]
  const alpha =
    alphaChannel === undefined
      ? 1
      : Math.max(
          0,
          Math.min(
            1,
            Number.parseFloat(alphaChannel) *
              (alphaChannel.endsWith('%') ? 0.01 : 1),
          ),
        )
  return { alpha, b: values[2], g: values[1], r: values[0] }
}

export function resolvePdfColor(value: unknown): null | string {
  const color = parseCssColor(value)
  if (!color) {
    return null
  }
  return `#${[color.r, color.g, color.b]
    .map((channel) =>
      Math.round(channel * color.alpha + 255 * (1 - color.alpha))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`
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

  return resolvePdfColor(value) ?? value.trim()
}
