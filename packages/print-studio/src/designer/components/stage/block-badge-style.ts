import type { Rect } from '../../../core/geometry'

import { canvasControlStyle } from './canvas-control-style'

export function blockBadgeStyle(
  bounds: Pick<Rect, 'x' | 'y'>,
  pxPerMm: number,
): Record<string, string> {
  return {
    left: `${bounds.x * pxPerMm}px`,
    top: `${bounds.y * pxPerMm}px`,
    ...canvasControlStyle(pxPerMm, 'left', 2),
  }
}
