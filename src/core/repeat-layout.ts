import type { Rect } from './geometry'
import type { PageNode, RepeatGroup } from './types'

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
  pageWidth: number,
): number {
  if (group.direction !== 'grid') {
    return 1
  }

  const gapX = Math.max(0, group.gapX)
  const requested = Math.max(1, Math.trunc(group.columns || 1))
  const available = Math.floor(
    (pageWidth - bounds.x + gapX) / (bounds.width + gapX),
  )

  return Math.max(1, Math.min(requested, available))
}

export function* layoutRepeatItems(
  bounds: Rect,
  group: RepeatGroup,
  page: Pick<PageNode, 'height' | 'width'>,
  itemCount: number,
  cursor: RepeatLayoutCursor,
): Generator<RepeatPlacement> {
  const columns = getRepeatColumnCount(bounds, group, page.width)
  const stepX = bounds.width + Math.max(0, group.gapX)
  const stepY = bounds.height + Math.max(0, group.gapY)
  let draftIndex = cursor.draftIndex
  let baseOffsetY = Math.max(0, cursor.bottomY - bounds.y)
  let row = 0
  let column = 0

  for (let index = 0; index < itemCount; index++) {
    if (column >= columns) {
      column = 0
      row += 1
    }

    let offsetY = baseOffsetY + row * stepY
    if (bounds.y + offsetY + bounds.height > page.height) {
      draftIndex += 1
      baseOffsetY = 0
      row = 0
      column = 0
      offsetY = 0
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
