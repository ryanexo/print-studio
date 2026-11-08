import type { PageLayout } from './page-layout'
import type { ElementNode } from './types'

import { getLayoutBounds } from './follow-layout'
import { resolvePageMargins } from './page-layout'

/** 流式内容的水平范围与起始 Y：用于判断哪些每页元素需要被避让 */
export interface AvoidanceRegion {
  width: number
  x: number
  y: number
}

/**
 * 每页重复元素（页眉 / 页脚 / 页码等）占用的版面是流式内容不可侵入的。
 * 与流式内容水平相交的重复元素：位于起始 Y 之上的视为页眉，抬高内容区上边界；
 * 位于起始 Y 之下的视为页脚，压低内容区下边界。与起始 Y 相交的元素视为设计时有意叠放，不避让。
 * 通过收窄页边距实现，布局引擎沿用 getPageContentRect 即可，无需感知避让。
 */
export function createAvoidingPageResolver(
  getPage: (draftIndex: number) => PageLayout,
  obstacles: ElementNode[],
  region: AvoidanceRegion,
): (draftIndex: number) => PageLayout {
  const epsilon = 0.000001
  const headerBottoms: number[] = []
  const footerTops: number[] = []
  for (const node of obstacles) {
    const bounds = getLayoutBounds([node])
    if (
      !node.visible ||
      !bounds ||
      bounds.x + bounds.width <= region.x + epsilon ||
      bounds.x >= region.x + region.width - epsilon
    ) {
      continue
    }
    if (bounds.y + bounds.height <= region.y + epsilon) {
      headerBottoms.push(bounds.y + bounds.height)
    } else if (bounds.y >= region.y - epsilon) {
      footerTops.push(bounds.y)
    }
  }
  if (headerBottoms.length === 0 && footerTops.length === 0) {
    return getPage
  }

  const headerBottom = Math.max(0, ...headerBottoms)
  const footerTop = Math.min(Infinity, ...footerTops)
  return (draftIndex) => {
    const layout = getPage(draftIndex)
    const margins = resolvePageMargins(layout.margins)
    return {
      ...layout,
      margins: {
        ...margins,
        bottom: Math.max(margins.bottom, layout.height - footerTop),
        top: Math.max(margins.top, headerBottom),
      },
    }
  }
}
