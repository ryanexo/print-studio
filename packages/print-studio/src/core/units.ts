/**
 * 单位换算。文档内部一律使用毫米（mm），字号使用磅（pt），
 * 屏幕渲染时按当前缩放换算为 CSS 像素。
 */

/** CSS 标准：96 CSS 像素 = 1 英寸 */
export const PX_PER_MM = 96 / 25.4

/** 1 磅 = 1/72 英寸 */
export const MM_PER_PT = 25.4 / 72

/** 毫米 → CSS 像素；`zoom` 为画布缩放比例。 */
export function mmToPx(mm: number, zoom = 1): number {
  return mm * PX_PER_MM * zoom
}

/** CSS 像素 → 毫米；`zoom` 为画布缩放比例。 */
export function pxToMm(px: number, zoom = 1): number {
  return px / (PX_PER_MM * zoom)
}

/** 磅 → 毫米。 */
export function ptToMm(pt: number): number {
  return pt * MM_PER_PT
}

/** 毫米 → 磅。 */
export function mmToPt(mm: number): number {
  return mm / MM_PER_PT
}

/** 磅 → CSS 像素；`zoom` 为画布缩放比例。 */
export function ptToPx(pt: number, zoom = 1): number {
  return pt * (96 / 72) * zoom
}

/** 把数值夹取到 `[min, max]` 区间。 */
export function clamp(value: number, min: number, max: number): number {
  if (value < min) {
    return min
  }
  if (value > max) {
    return max
  }
  return value
}

/** 四舍五入到指定小数位，用于消除浮点误差，保持 JSON 干净 */
export function round(value: number, digits = 2): number {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}
