/**
 * 坐标空间转换（参考 Illustrator 画板坐标机制）。
 *
 * 三套坐标：
 * - 局部坐标（local）：以所属页面（画板）左上角为 (0, 0)，元素 / 参考线 / 选框一律存储此坐标；
 * - 全局坐标（content）：画布内容空间，页面通过 `origin`（页面左上角的全局位置）放置其中；
 * - 屏幕坐标（client）：指针事件的 clientX / clientY，经内容容器包围盒与缩放换算为全局坐标。
 *
 * 页面位置只影响 `origin`，从不写入元素局部坐标。本文件框架无关，仅含纯函数。
 */

import type { Point } from './geometry'

/** 页面左上角在全局（画布内容）空间的位置，mm */
export type SpaceOrigin = Point

/** 全局坐标 → 页面局部坐标 */
export function globalToLocal(origin: SpaceOrigin, point: Point): Point {
  return { x: point.x - origin.x, y: point.y - origin.y }
}

/** 页面局部坐标 → 全局坐标 */
export function localToGlobal(origin: SpaceOrigin, point: Point): Point {
  return { x: point.x + origin.x, y: point.y + origin.y }
}

/**
 * 屏幕坐标 → 全局坐标。
 * `contentRect` 为内容容器的 getBoundingClientRect（已含滚动偏移），`pxPerMm` 为当前缩放后的像素密度。
 */
export function clientToGlobal(
  contentRect: Pick<DOMRect, 'left' | 'top'>,
  client: Point,
  pxPerMm: number,
): Point {
  return {
    x: (client.x - contentRect.left) / pxPerMm,
    y: (client.y - contentRect.top) / pxPerMm,
  }
}

/** 屏幕坐标 → 页面局部坐标 */
export function clientToLocal(
  contentRect: Pick<DOMRect, 'left' | 'top'>,
  origin: SpaceOrigin,
  client: Point,
  pxPerMm: number,
): Point {
  return globalToLocal(origin, clientToGlobal(contentRect, client, pxPerMm))
}

/** 页面局部坐标 → 屏幕坐标 */
export function localToClient(
  contentRect: Pick<DOMRect, 'left' | 'top'>,
  origin: SpaceOrigin,
  point: Point,
  pxPerMm: number,
): Point {
  const global = localToGlobal(origin, point)
  return {
    x: global.x * pxPerMm + contentRect.left,
    y: global.y * pxPerMm + contentRect.top,
  }
}
