import { trans } from '@/locales/runtime'
/**
 * 文档展开：模板 + 打印输入 → 解析后的具体文档。
 *
 * 这是"数据上下文"层与"渲染引擎"层的边界：
 *  - 解析全部数据绑定（内嵌 {{ }} 表达式、表格行绑定）
 *  - 展开循环区块（RepeatGroup）：每个数组元素生成一份副本，按方向平铺，
 *    超出页高自动分页——静态元素（标题 / 表头等非成员）在每个输出页上重复
 *
 * 输出仍是合法的 PrintDocument，因此现有 HTML / PDF 解析器无需感知数据绑定。
 */

import type { RepeatLayoutCursor } from './repeat-layout'
import type { ElementNode, PageNode, PrintDocument, RepeatGroup } from './types'

import {
  createChildContext,
  createDataContext,
  resolveElementNode,
  resolvePath,
  WarningCollector,
} from './data-context'
import { cloneElement, createId } from './document-model'
import { translateNodePatch, unionRects } from './geometry'
import { getRepeatColumnCount, layoutRepeatItems } from './repeat-layout'

export interface ExpandResult {
  document: PrintDocument
  warnings: string[]
}

/** 展开模板：resolve 全部绑定 + 物化循环区块（可产生额外输出页） */
export function expandDocument(
  template: PrintDocument,
  input: Record<string, unknown>,
): ExpandResult {
  const warnings = new WarningCollector()
  const context = createDataContext(input)
  const groups = template.repeatGroups ?? []
  const pages: PageNode[] = []
  for (const page of template.pages) {
    pages.push(...expandPage(page, groups, context, warnings))
  }
  return {
    document: {
      name: template.name,
      pages,
      version: template.version,
    },
    warnings: warnings.list(),
  }
}

/** 单个输出草稿页（尚未分配 id / 名称） */
interface PageDraft {
  elements: ElementNode[]
}

function expandPage(
  page: PageNode,
  groups: RepeatGroup[],
  context: ReturnType<typeof createDataContext>,
  warnings: WarningCollector,
): PageNode[] {
  const pageGroups = groups.filter((group) => group.pageId === page.id)
  const memberIds = new Set(pageGroups.flatMap((group) => group.elementIds))
  const staticElements = page.elements
    .filter((node) => !memberIds.has(node.id))
    .map((node) => resolveElementNode(node, context, warnings))

  const drafts: PageDraft[] = [{ elements: [...staticElements] }]
  // 排版游标：同一页的多个循环区块依序向下续排，互不重叠
  const cursor = { bottomY: 0, draftIndex: 0 }
  for (const group of pageGroups) {
    expandGroup(drafts, group, page, staticElements, context, warnings, cursor)
  }

  return drafts.map((draft, index) => {
    return {
      background: page.background,
      elements: draft.elements,
      guides: index === 0 ? page.guides : [],
      height: page.height,
      id: index === 0 ? page.id : createId('page'),
      name: index === 0 ? page.name : `${page.name} · ${index + 1}`,
      width: page.width,
    }
  })
}

/**
 * 在输出草稿序列上展开一个循环区块。
 * 区块成员以设计时元素为原型（copy #0 保持原位），副本按方向平铺，
 * 当前页放不下时追加新草稿页（静态元素随之复制，实现"每页都有表头"）。
 * cursor 记录前序区块铺到的位置（draftIndex + 该页已占用底部 Y），
 * 同页多个区块依序向下续排。
 */
function expandGroup(
  drafts: PageDraft[],
  group: RepeatGroup,
  page: PageNode,
  staticElements: ElementNode[],
  context: ReturnType<typeof createDataContext>,
  warnings: WarningCollector,
  cursor: RepeatLayoutCursor,
): void {
  const prototypes = page.elements.filter((node) =>
    group.elementIds.includes(node.id),
  )
  if (prototypes.length === 0) {
    return
  }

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

  const measured = unionRects(prototypes)
  if (!measured) {
    return
  }
  const bounds = {
    ...measured,
    height: Math.max(1, measured.height),
    width: Math.max(1, measured.width),
  }
  const columns = getRepeatColumnCount(bounds, group, page.width)
  const requested = Math.max(1, Math.trunc(group.columns || 1))
  if (group.direction === 'grid' && columns < requested) {
    warnings.add(
      trans('core.documentExpand.repeatColumnsAdjusted', {
        columnCount: columns,
        groupName: group.name,
      }),
    )
  }

  const placements = layoutRepeatItems(bounds, group, page, items.length, {
    ...cursor,
    draftIndex: Math.min(cursor.draftIndex, drafts.length - 1),
  })

  let index = 0
  for (const placement of placements) {
    if (!drafts[placement.draftIndex]) {
      drafts.push({
        elements: staticElements.map((node) => {
          return { ...node }
        }),
      })
    }

    const child = createChildContext(context, {
      collectionPath: group.collection,
      index,
      item: items[index],
    })
    drafts[placement.draftIndex].elements.push(
      ...materializeGroup(
        prototypes,
        placement.offsetX,
        placement.offsetY,
        child,
        warnings,
      ),
    )
    cursor.bottomY = placement.bottomY
    index += 1
  }

  cursor.draftIndex = drafts.length - 1
}

function materializeGroup(
  prototypes: ElementNode[],
  offsetX: number,
  offsetY: number,
  context: ReturnType<typeof createDataContext>,
  warnings: WarningCollector,
): ElementNode[] {
  return prototypes.map((prototype) => {
    const copy = cloneElement(prototype)
    Object.assign(copy, translateNodePatch(copy, offsetX, offsetY))

    return resolveElementNode(copy, context, warnings)
  })
}
