import { trans } from '@/locales/runtime'

import type { DataContext, WarningCollector } from './data-context'
import type { Rect } from './geometry'
import type { PageLayout } from './page-layout'
import type { RepeatLayoutCursor } from './repeat-layout'
import type { ElementNode, RepeatGroup } from './types'

import {
  createChildContext,
  resolveElementNode,
  resolvePath,
} from './data-context'
import { cloneElement } from './document-model'
import { translateNodePatch } from './geometry'
import { getRepeatColumnCount, layoutRepeatItems } from './repeat-layout'

export interface MaterializedPlacement extends RepeatLayoutCursor {
  elements: ElementNode[]
}

export function* expandRepeatGroup(options: {
  bounds: Rect
  context: DataContext
  cursor: RepeatLayoutCursor
  getPage: (draftIndex: number) => PageLayout
  group: RepeatGroup
  prototypes: ElementNode[]
  warnings: WarningCollector
}): Generator<MaterializedPlacement> {
  const { context, cursor, getPage, group, prototypes, warnings } = options
  const items = resolvePath(context, group.collection)
  if (!Array.isArray(items)) {
    warnings.add(
      trans('core.documentExpand.repeatCollectionMissing', {
        collection: group.collection,
        groupName: group.name,
      }),
    )
    return
  }

  const bounds = {
    ...options.bounds,
    height: Math.max(1, options.bounds.height),
    width: Math.max(1, options.bounds.width),
  }
  const layout = getPage(cursor.draftIndex)
  const columns = getRepeatColumnCount(bounds, group, layout)
  const requested = Math.max(1, Math.trunc(group.columns || 1))
  if (group.direction === 'grid' && columns < requested) {
    warnings.add(
      trans('core.documentExpand.repeatColumnsAdjusted', {
        columnCount: columns,
        groupName: group.name,
      }),
    )
  }

  let index = 0
  for (const placement of layoutRepeatItems(
    bounds,
    group,
    layout,
    items.length,
    cursor,
    getPage,
  )) {
    const child = createChildContext(context, {
      collectionPath: group.collection,
      index,
      item: items[index],
    })
    const elements = prototypes.map((prototype) => {
      const copy = cloneElement(prototype)
      Object.assign(
        copy,
        translateNodePatch(copy, placement.offsetX, placement.offsetY),
      )
      return resolveElementNode(copy, child, warnings)
    })
    yield {
      bottomY: placement.bottomY,
      draftIndex: placement.draftIndex,
      elements,
    }
    index += 1
  }
}
