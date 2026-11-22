/**
 * 虚线样式：HTML（SVG stroke-dasharray）与 PDF（setLineDashPattern）
 * 都以毫米为单位解释，保证两端渲染一致。
 */

import type { DashStyle } from '../types'

/** 各虚线风格对应的 dash 数组（毫米）：实线为空数组。 */
export const DASH_PATTERNS: Record<DashStyle, number[]> = {
  dashed: [3, 2],
  dotted: [0.4, 1.6],
  solid: [],
}

/** 将虚线风格值解析为 dash 数组（毫米）；无效值按实线处理。 */
export function dashArrayFor(style: unknown): number[] {
  const key = (typeof style === 'string' ? style : 'solid') as DashStyle
  return DASH_PATTERNS[key] ?? DASH_PATTERNS.solid
}

/** 将 dash 数组转为 CSS stroke-dasharray 值（如 `'3mm 2mm'`）；空数组返回 `'none'`。 */
export function dashArrayToCss(pattern: number[]): string {
  if (pattern.length === 0) {
    return 'none'
  }
  return pattern.map((v) => `${v}mm`).join(' ')
}
