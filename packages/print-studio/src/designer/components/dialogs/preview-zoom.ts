import type { Point } from '../../../core/geometry'

import { clamp } from '../../../core/units'

/** 计算预览的滚轮缩放倍率；普通滚轮交给视口滚动。 */
export function previewWheelScale(
  event: Pick<WheelEvent, 'ctrlKey' | 'deltaY' | 'metaKey'>,
  scale: number,
): number | undefined {
  if (!event.ctrlKey && !event.metaKey) {
    return undefined
  }
  return clamp(scale * Math.exp(-event.deltaY * 0.0018), 0.1, 3)
}

/** 计算保持指针所指内容位置所需的视口滚动增量。 */
export function previewZoomOffset(
  pointer: Point,
  previous: Pick<DOMRectReadOnly, 'left' | 'top'>,
  current: Pick<DOMRectReadOnly, 'left' | 'top'>,
  scaleRatio: number,
): Point {
  return {
    x: current.left + (pointer.x - previous.left) * scaleRatio - pointer.x,
    y: current.top + (pointer.y - previous.top) * scaleRatio - pointer.y,
  }
}
