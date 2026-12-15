import type { Rect } from '../../../core/geometry'

/** 循环区块与跟随块共用角标尺寸和相对锚点的屏幕间距。 */
export const blockBadgeClass =
  'absolute z-canvas-repeat-label -mt-0.5 flex h-4.5 -translate-y-full cursor-move items-center gap-1 rounded-sm px-1.5 text-caption'

/** 将区块左上角从页面毫米坐标换算为画布坐标。 */
export function blockBadgeStyle(
  bounds: Pick<Rect, 'x' | 'y'>,
  pxPerMm: number,
): Record<string, string> {
  return {
    left: `${bounds.x * pxPerMm}px`,
    top: `${bounds.y * pxPerMm}px`,
  }
}
