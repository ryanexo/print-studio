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

import type { ElementNode, PageNode, PrintDocument, RepeatGroup } from './types'

import {
  createChildContext,
  createDataContext,
  resolveElementNode,
  resolvePath,
  WarningCollector,
} from './data-context'
import { cloneElement, createId } from './document-model'
import { translateNodePatch } from './geometry'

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

  return drafts.map((draft, index) => ({
    background: page.background,
    elements: draft.elements,
    guides: index === 0 ? page.guides : [],
    height: page.height,
    id: index === 0 ? page.id : createId('page'),
    name: index === 0 ? page.name : `${page.name} · ${index + 1}`,
    width: page.width,
  }))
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
  cursor: { bottomY: number; draftIndex: number },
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
      `循环区块「${group.name}」绑定失败: ${group.collection}（数据中不存在该数组，区块内容已隐藏）`,
    )
    return
  }

  // 区块几何（以设计时原型为准，忽略旋转对布局步进的影响）
  const minX = Math.min(...prototypes.map((node) => node.x))
  const minY = Math.min(...prototypes.map((node) => node.y))
  const maxX = Math.max(...prototypes.map((node) => node.x + node.width))
  const maxY = Math.max(...prototypes.map((node) => node.y + node.height))
  const blockWidth = Math.max(1, maxX - minX)
  const blockHeight = Math.max(1, maxY - minY)

  const isGrid = group.direction === 'grid'
  const gapX = Math.max(0, group.gapX)
  const gapY = Math.max(0, group.gapY)
  let columns = 1
  if (isGrid) {
    const requested = Math.max(1, Math.trunc(group.columns || 1))
    const available = Math.floor(
      (page.width - minX + gapX) / (blockWidth + gapX),
    )
    columns = Math.max(1, Math.min(requested, available))
    if (columns < requested) {
      warnings.add(`循环区块「${group.name}」按页宽自动调整为 ${columns} 列`)
    }
  }

  // 从排版游标续排：首个区块保持原型位置，后续区块从前序内容底部之下开始
  let target = drafts[Math.min(cursor.draftIndex, drafts.length - 1)]
  let baseOffsetY = Math.max(0, cursor.bottomY - minY)
  let row = 0
  let col = 0
  for (const [index, item] of items.entries()) {
    if (isGrid && col >= columns) {
      col = 0
      row += 1
    }
    // 纵向：row 即副本序号；网格：col/row 组合定位
    let dy = baseOffsetY + row * (blockHeight + gapY)
    if (minY + dy + blockHeight > page.height) {
      if (isGrid && col > 0) {
        // 同一行放不下 → 先换行再试一次
        col = 0
        row += 1
        dy = baseOffsetY + row * (blockHeight + gapY)
      }
      if (minY + dy + blockHeight > page.height) {
        // 仍然放不下 → 分页：新页从块顶重新排布，静态元素（表头等）随页重复
        drafts.push({ elements: staticElements.map((node) => ({ ...node })) })
        target = drafts[drafts.length - 1]
        cursor.draftIndex = drafts.length - 1
        baseOffsetY = 0
        row = 0
        col = 0
        dy = 0
      }
    }
    const dx = isGrid ? col * (blockWidth + gapX) : 0
    const child = createChildContext(context, {
      collectionPath: group.collection,
      index,
      item,
    })
    for (const prototype of prototypes) {
      const copy = cloneElement(prototype)
      // translateNodePatch：点驱动元素（线）副本连带平移顶点
      Object.assign(copy, translateNodePatch(copy, dx, dy))
      target.elements.push(resolveElementNode(copy, child, warnings))
    }
    cursor.bottomY = minY + dy + blockHeight
    if (isGrid) {
      col += 1
    } else {
      row += 1
    }
  }
  cursor.draftIndex = drafts.length - 1
}
