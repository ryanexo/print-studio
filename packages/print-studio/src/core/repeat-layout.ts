import type { Rect } from './geometry'
import type { PageLayout } from './page-layout'
import type { RepeatGroup } from './types'

import { getPageContentRect } from './page-layout'

/** 排布游标：当前草稿页索引与该页已占用的底部 Y（mm）。 */
export interface RepeatLayoutCursor {
  /** 当前草稿页内已占用的底部 Y（mm），下一行从这里续排。 */
  bottomY: number
  /** 当前草稿页在输出草稿序列中的索引。 */
  draftIndex: number
}

/** 单个循环副本的落点：所在草稿页索引、平移量与该行底部 Y（mm）。 */
export interface RepeatPlacement {
  /** 该行排布完成后，所在草稿页已占用的底部 Y（mm）。 */
  bottomY: number
  /** 副本所在的草稿页索引。 */
  draftIndex: number
  /** 把副本元素从设计位置平移到落位的 X 偏移量（mm）。 */
  offsetX: number
  /** 把副本元素从设计位置平移到落位的 Y 偏移量（mm）。 */
  offsetY: number
}

/**
 * 计算网格方向的列数：按页面内容宽度与副本宽度、列间距推算可容纳列数，
 * 取设计列数与可容纳列数的较小值；非网格方向返回 1。
 */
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

/**
 * 逐项计算循环副本的落点：
 *
 * - `'page'`：每条数据独占一页，保持设计位置。
 * - `'vertical'` / `'grid'`：按行向下排布，当前页放不下时换页；`'grid'` 一行多列
 *   （列数由 getRepeatColumnCount 决定），`'vertical'` 每行一列。换页时
 *   `positionMode: 'fixed'` 回到设计起始 Y，`'flow'` 从内容区顶部续排。
 */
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
