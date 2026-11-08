/**
 * 文档展开：模板 + 打印输入 → 解析后的具体文档。
 *
 * 这是"数据上下文"层与"渲染引擎"层的边界：
 *  - 解析全部数据绑定（内嵌 {{ }} 表达式、表格行绑定）
 *  - 展开循环区块（RepeatGroup）：每个数组元素生成一份副本，按方向平铺，
 *    超出页高自动分页——仅声明"每页显示"的静态元素（页眉 / 页脚等）在每个输出页上重复，
 *    其余静态元素只出现在所属页面；流式内容自动避让每页元素
 *
 * 输出仍是合法的 PrintDocument，因此现有 HTML / PDF 解析器无需感知数据绑定。
 */

import type {
  ElementPaginateContext,
  ElementRegistry,
} from './element-registry'
import type { PageLayout } from './page-layout'
import type { RepeatLayoutCursor } from './repeat-layout'
import type { ElementNode, PageNode, PrintDocument, RepeatGroup } from './types'

import {
  createDataContext,
  resolveElementNode,
  WarningCollector,
} from './data-context'
import {
  createId,
  resolveDocumentPageLayout,
  resolvePageTemplates,
} from './document-model'
import { createDocumentBindingSession } from './document-variable-resolver'
import { elementRegistry, resolveElementRegistry } from './element-registry'
import { expandFlowPage } from './flow-expand'
import { validateFollowBlocks } from './follow-block'
import { unionRects } from './geometry'
import { createAvoidingPageResolver } from './page-avoidance'
import { getPageContentRect } from './page-layout'
import { expandRepeatGroup } from './repeat-expand'

export interface ExpandResult {
  document: PrintDocument
  warnings: string[]
}

export function expandDocument(
  template: PrintDocument,
  input: Record<string, unknown>,
  elements: ElementRegistry = elementRegistry,
): ExpandResult {
  validateFollowBlocks(template)
  const warnings = new WarningCollector()
  const bindings = createDocumentBindingSession(input)
  const context = bindings.context
  context.elements = elements
  const groups = template.repeatGroups ?? []
  const pages: PageNode[] = []
  for (const page of template.pages) {
    const firstPageNumber = pages.length + 1
    const getPage = (draftIndex: number): PageLayout => {
      return resolveDocumentPageLayout(
        template,
        page,
        firstPageNumber + draftIndex,
      )
    }
    if (template.followBlocks?.some((block) => block.pageId === page.id)) {
      const drafts = expandFlowPage({
        context,
        document: template,
        getPage,
        page,
        warnings,
      })
      pages.push(
        ...drafts.map((elements, index) => {
          return {
            ...getPage(index),
            background: page.background,
            elements,
            guides: index === 0 ? page.guides : [],
            id: index === 0 ? page.id : createId('page'),
            name: index === 0 ? page.name : `${page.name} · ${index + 1}`,
            templateId: page.templateId,
          }
        }),
      )
    } else {
      pages.push(...expandPage(page, groups, context, warnings, getPage))
    }
  }
  const materialized = resolvePageTemplates({ ...template, pages }, (node) =>
    resolveElementNode(node, context, warnings),
  )
  return {
    document: bindings.resolve(
      {
        name: template.name,
        pages: materialized.pages,
        version: template.version,
      },
      warnings,
    ),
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
  getPage: (draftIndex: number) => PageLayout,
): PageNode[] {
  getPageContentRect(getPage(0))
  const pageGroups = groups.filter((group) => group.pageId === page.id)
  const memberIds = new Set(pageGroups.flatMap((group) => group.elementIds))
  const staticElements = page.elements
    .filter((node) => !memberIds.has(node.id))
    .map((node) => resolveElementNode(node, context, warnings))
  const registry = resolveElementRegistry(context)
  const everyPageElements = staticElements.filter((node) => {
    return node.repeatOnEveryPage === true && !registry.get(node.type)?.paginate
  })

  const drafts: PageDraft[] = [{ elements: [...staticElements] }]
  const cursor = { bottomY: 0, draftIndex: 0 }
  for (const group of pageGroups) {
    expandGroup(
      drafts,
      group,
      page,
      everyPageElements,
      context,
      warnings,
      cursor,
      getPage,
    )
  }
  paginateStaticElements(
    drafts,
    staticElements,
    everyPageElements,
    getPage,
    warnings,
    registry,
  )

  return drafts.map((draft, index) => {
    return {
      ...getPage(index),
      background: page.background,
      elements: draft.elements,
      guides: index === 0 ? page.guides : [],
      id: index === 0 ? page.id : createId('page'),
      name: index === 0 ? page.name : `${page.name} · ${index + 1}`,
      templateId: page.templateId,
    }
  })
}

function paginateStaticElements(
  drafts: PageDraft[],
  staticElements: ElementNode[],
  everyPageElements: ElementNode[],
  getPage: (draftIndex: number) => PageLayout,
  warnings: WarningCollector,
  elements: ElementRegistry,
): void {
  const continuationChunks: ElementNode[] = []
  for (const node of staticElements) {
    const paginate = elements.get(node.type)?.paginate
    if (!paginate) {
      continue
    }
    const continuationStart = drafts.length + continuationChunks.length
    const getAvoidingPage = createAvoidingPageResolver(
      getPage,
      everyPageElements,
      { width: node.width, x: node.x, y: node.y },
    )
    const getChunkPage = (chunkIndex: number): PageLayout => {
      return getAvoidingPage(
        chunkIndex === 0 ? 0 : continuationStart + chunkIndex - 1,
      )
    }
    const context: ElementPaginateContext = {
      getPage: getChunkPage,
      node,
      page: getAvoidingPage(0),
      props: node.props,
      warnings,
    }
    const chunks = paginate(context)
    if (!chunks || chunks.length === 0) {
      continue
    }
    chunks.forEach((chunk, index) => {
      const copy: ElementNode = {
        ...node,
        height: chunk.height,
        props: chunk.props,
        y: chunk.y ?? node.y,
      }
      if (index === 0) {
        const nodeIndex = drafts[0].elements.findIndex(
          (entry) => entry.id === node.id,
        )
        drafts[0].elements.splice(nodeIndex, 1, copy)
      } else {
        continuationChunks.push(copy)
      }
    })
  }

  // 每个延续页 = 每页重复元素 + 对应延续块；其余静态元素只留在所属页面
  const continuationDrafts: PageDraft[] = continuationChunks.map((chunk) => {
    const repeated = everyPageElements.map((node) => {
      return { ...node }
    })
    return { elements: [...repeated, chunk] }
  })

  // 表格延续页排在循环区块展开页之后（两者共存属少见场景，顺序从简）
  drafts.push(...continuationDrafts)
}

/**
 * 在输出草稿序列上展开一个循环区块。
 * 区块成员以设计时元素为原型（copy #0 保持原位），副本按方向平铺，
 * 当前页放不下时追加新草稿页（每页重复元素随之复制，实现"每页都有表头"，区块自动避让它们）。
 * cursor 记录前序区块铺到的位置（draftIndex + 该页已占用底部 Y），
 * 同页多个区块依序向下续排。
 */
function expandGroup(
  drafts: PageDraft[],
  group: RepeatGroup,
  page: PageNode,
  everyPageElements: ElementNode[],
  context: ReturnType<typeof createDataContext>,
  warnings: WarningCollector,
  cursor: RepeatLayoutCursor,
  getPage: (draftIndex: number) => PageLayout,
): void {
  const prototypes = page.elements.filter((node) =>
    group.elementIds.includes(node.id),
  )
  if (prototypes.length === 0) {
    return
  }

  const measured = unionRects(prototypes)
  if (!measured) {
    return
  }
  const placements = expandRepeatGroup({
    bounds: measured,
    context,
    cursor: {
      ...cursor,
      draftIndex: Math.min(cursor.draftIndex, drafts.length - 1),
    },
    getPage: createAvoidingPageResolver(getPage, everyPageElements, measured),
    group,
    prototypes,
    warnings,
  })

  for (const placement of placements) {
    if (!drafts[placement.draftIndex]) {
      drafts.push({
        elements: everyPageElements.map((node) => {
          return { ...node }
        }),
      })
    }

    drafts[placement.draftIndex].elements.push(...placement.elements)
    cursor.bottomY = placement.bottomY
  }

  cursor.draftIndex = drafts.length - 1
}
