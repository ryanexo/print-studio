/**
 * 虚线样式：HTML（SVG stroke-dasharray）与 PDF（setLineDashPattern）
 * 都以毫米为单位解释，保证两端渲染一致。
 */

import type { DashStyle } from '../types'

export const DASH_PATTERNS: Record<DashStyle, number[]> = {
  dashed: [3, 2],
  dotted: [0.4, 1.6],
  solid: [],
}

export function dashArrayFor(style: unknown): number[] {
  const key = (typeof style === 'string' ? style : 'solid') as DashStyle
  return DASH_PATTERNS[key] ?? DASH_PATTERNS.solid
}

export function dashArrayToCss(pattern: number[]): string {
  if (pattern.length === 0) {
    return 'none'
  }
  return pattern.map((v) => `${v}mm`).join(' ')
}
