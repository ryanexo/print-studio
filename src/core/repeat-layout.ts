import { trans } from '@/locales/runtime'

import type { Rect } from './geometry'
import type { PageLayout } from './page-layout'
import type { RepeatGroup } from './types'

import { DesignerException } from './errors'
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
  itemCount: number,
  cursor: RepeatLayoutCursor,
  getPage: (draftIndex: number) => PageLayout = () => page,
): Generator<RepeatPlacement> {
  if (itemCount === 0) {
    return
  }

  let draftIndex = cursor.draftIndex
  let layout = getPage(draftIndex)
  let contentRect = getPageContentRect(layout)
  let columns = getRepeatColumnCount(bounds, group, layout)
  const stepX = bounds.width + Math.max(0, group.gapX)
  const stepY = bounds.height + Math.max(0, group.gapY)
  let baseOffsetY = Math.max(0, cursor.bottomY - bounds.y)
  let row = 0
  let column = 0

  for (let index = 0; index < itemCount; index++) {
    if (column >= columns) {
      column = 0
      row += 1
    }

    let offsetY = baseOffsetY + row * stepY
    if (
      bounds.y + offsetY + bounds.height >
      contentRect.y + contentRect.height + 0.000001
    ) {
      draftIndex += 1
      layout = getPage(draftIndex)
      contentRect = getPageContentRect(layout)
      columns = getRepeatColumnCount(bounds, group, layout)
      const continuationY =
        group.positionMode === 'flow' ? contentRect.y : bounds.y
      baseOffsetY = continuationY - bounds.y
      row = 0
      column = 0
      offsetY = baseOffsetY
    }

    if (
      bounds.width > contentRect.width ||
      bounds.x + bounds.width > contentRect.x + contentRect.width + 0.000001 ||
      bounds.y + offsetY + bounds.height >
        contentRect.y + contentRect.height + 0.000001
    ) {
      throwRepeatLayoutError(group)
    }

    yield {
      bottomY: bounds.y + offsetY + bounds.height,
      draftIndex,
      offsetX: column * stepX,
      offsetY,
    }

    column += 1
  }
}

function throwRepeatLayoutError(group: RepeatGroup): never {
  throw new DesignerException(
    trans('core.pageLayout.repeatTooLarge', { groupName: group.name }),
    { code: 'repeat.content-too-small' },
  )
}
