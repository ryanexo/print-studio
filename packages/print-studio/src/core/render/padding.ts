/** 内边距（mm），按 CSS 顺序使用统一值、[上下, 左右] 或 [上, 右, 下, 左]。 */
export type PaddingMm =
  [number, number, number, number] | [number, number] | number

/** 校验模板中的内边距，保留零值及原有分组。 */
export function isPaddingMm(value: unknown): value is PaddingMm {
  if (Array.isArray(value)) {
    return (
      (value.length === 2 || value.length === 4) && [...value].every(isDistance)
    )
  }
  return isDistance(value)
}

function isDistance(value: unknown): boolean {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

/** 展开为物理四边，供内容框定位与尺寸计算共用。 */
export function paddingSides(value: PaddingMm) {
  if (typeof value === 'number') {
    return { bottom: value, left: value, right: value, top: value }
  }
  const [top, right, bottom = top, left = right] = value
  return { bottom, left, right, top }
}

/** 返回内边距在行高方向占用的总高度（mm）。 */
export function verticalPaddingMm(value: PaddingMm): number {
  const { bottom, top } = paddingSides(value)
  return top + bottom
}
