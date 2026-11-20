import type { Rect } from './geometry'
import type { PageLayout } from './page-layout'
import type { RepeatGroup } from './types'

import { getPageContentRect } from './page-layout'

export interface RepeatLayoutCursor {
  bottomY: number
  draftIndex: number
}

export interface RepeatPlacement {
  bottomY: number
  draftIndex: number
  offsetX: number
  offsetY: number
}

export function getRepeatColumnCount(
  bounds: Rect,
  group: RepeatGroup,
  page: PageLayout,
): number {
  if (group.direction !== 'grid') {
    return 1
  }

  const gapX = Math.max(0, group.gapX)
  const contentRect = getPageContentRect(page)
  const requested = Math.max(1, Math.trunc(group.columns || 1))
  const available = Math.floor(
    (contentRect.x + contentRect.width - bounds.x + gapX) /
      (bounds.width + gapX),
  )

  return Math.max(1, Math.min(requested, available))
}

export function* layoutRepeatItems(
  bounds: Rect,
  group: RepeatGroup,
  page: PageLayout,
  items: readonly Rect[],
  cursor: RepeatLayoutCursor,
  getPage: (draftIndex: number) => PageLayout = () => page,
): Generator<RepeatPlacement> {
  if (items.length === 0) {
    return
  }

  if (group.direction === 'page') {
    const firstPage = cursor.draftIndex + (cursor.bottomY > bounds.y ? 1 : 0)
    for (const [index, item] of items.entries()) {
      const content = getPageContentRect(getPage(firstPage + index))
      yield {
        bottomY: Math.max(content.y + content.height, bounds.y + item.height),
        draftIndex: firstPage + index,
        offsetX: bounds.x - item.x,
        offsetY: bounds.y - item.y,
      }
    }
    return
  }

  let draftIndex = cursor.draftIndex
  const stepX = bounds.width + Math.max(0, group.gapX)
  let top = Math.max(bounds.y, cursor.bottomY)
  let index = 0

  while (index < items.length) {
    let layout = getPage(draftIndex)
    let contentRect = getPageContentRect(layout)
    let columns = getRepeatColumnCount(bounds, group, layout)
    let rowBounds = items.slice(index, index + columns)
    let rowHeight = Math.max(1, ...rowBounds.map((item) => item.height))

    if (
      top + rowHeight > contentRect.y + contentRect.height + 0.000001 &&
      (index > 0 || top > contentRect.y + 0.000001)
    ) {
      draftIndex += 1
      layout = getPage(draftIndex)
      contentRect = getPageContentRect(layout)
      columns = getRepeatColumnCount(bounds, group, layout)
      top = group.positionMode === 'flow' ? contentRect.y : bounds.y
      rowBounds = items.slice(index, index + columns)
      rowHeight = Math.max(1, ...rowBounds.map((item) => item.height))
    }

    const bottomY = top + rowHeight
    for (const [column, item] of rowBounds.entries()) {
      yield {
        bottomY,
        draftIndex,
        offsetX: bounds.x + column * stepX - item.x,
        offsetY: top - item.y,
      }
    }

    index += rowBounds.length
    top = bottomY + Math.max(0, group.gapY)
  }
}
