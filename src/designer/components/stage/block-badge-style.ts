import type { Rect } from '@/core/geometry'

import { PX_PER_MM } from '@/core/units'

export function blockBadgeStyle(
  bounds: Pick<Rect, 'x' | 'y'>,
  pxPerMm: number,
): Record<string, string> {
  const scale = pxPerMm / PX_PER_MM

  return {
    left: `${bounds.x * pxPerMm}px`,
    top: `${bounds.y * pxPerMm - 2 * scale}px`,
    transform: `scale(${scale}) translateY(-100%)`,
    transformOrigin: 'top left',
  }
}
