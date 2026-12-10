import type { DataContext, WarningCollector } from './data-context'
import type { Rect } from './geometry'
import type { PageLayout } from './page-layout'
import type { RepeatLayoutCursor } from './repeat-layout'
import type { ElementNode, RepeatGroup } from './types'

import { trans } from '../locales/runtime'
import {
  createChildContext,
  resolveElementNode,
  resolvePath,
} from './data-context'
import { cloneElement } from './document-model'
import { resolveElementRegistry } from './element-registry'
import { translateNodePatch } from './geometry'
import { getLayoutBounds } from './layout-bounds'
import { getRepeatColumnCount, layoutRepeatItems } from './repeat-layout'

/**
 * 物化后的循环副本落点：已解析的副本元素及其所在草稿页索引、该页已占用底部 Y。
 */
export interface MaterializedPlacement extends RepeatLayoutCursor {
  /** 该副本包含的成员元素（已解析绑定并平移到落位）。 */
  elements: ElementNode[]
}

/**
 * 展开循环区块：按绑定的数组路径逐项生成成员原型的解析副本（每项注入循环上下文），
 * 依区块方向计算落点并逐个产出；数组路径缺失时记录告警并产出空序列。
 */
export function* expandRepeatGroup(
  options: Parameters<typeof expandRepeatGroupSteps>[0],
): Generator<MaterializedPlacement> {
  for (const placement of expandRepeatGroupSteps(options)) {
    if (placement) {
      yield placement
    }
  }
}

/** 浏览器预览可在解析区块副本期间让步；空值仅代表检查点。 */
export function* expandRepeatGroupSteps(options: {
  bounds: Rect
  context: DataContext
  cursor: RepeatLayoutCursor
  getPage: (draftIndex: number) => PageLayout
  group: RepeatGroup
  prototypes: ElementNode[]
  warnings: WarningCollector
}): Generator<MaterializedPlacement | undefined> {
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

  const registry = resolveElementRegistry(context)
  const resolvedItems = []
  for (const [index, item] of items.entries()) {
    const child = createChildContext(context, {
      collectionPath: group.collection,
      index,
      item,
    })
    const elements = prototypes.map((prototype) => {
      return resolveElementNode(cloneElement(prototype), child, warnings)
    })

    resolvedItems.push({
      bounds: getLayoutBounds(elements, registry) ?? options.bounds,
      elements,
    })
    if (index % 64 === 63) {
      yield undefined
    }
  }
  const bounds = {
    ...options.bounds,
    width: resolvedItems.reduce(
      (width, item) => Math.max(width, item.bounds.width),
      1,
    ),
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
    resolvedItems.map((item) => item.bounds),
    cursor,
    getPage,
  )) {
    const elements = resolvedItems[index].elements
    for (const copy of elements) {
      Object.assign(
        copy,
        translateNodePatch(copy, placement.offsetX, placement.offsetY),
      )
    }

    yield {
      bottomY: placement.bottomY,
      draftIndex: placement.draftIndex,
      elements,
    }
    index += 1
  }
}
