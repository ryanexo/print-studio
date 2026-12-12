/**
 * 文档展开：模板 + 打印输入 → 解析后的具体文档。
 *
 * 这是"数据上下文"层与"渲染引擎"层的边界：
 *  - 解析全部数据绑定（内嵌 {{ }} 表达式、表格行绑定）
 *  - 展开循环区块（RepeatGroup）：每个数组元素生成一份副本，按方向平铺，
 *    超出页高自动分页；静态元素只出现在所属页面，跨页公共内容由页面模板提供
 *
 * 输出是独立的 PrintDocument（不回写原始模板），解析器按普通文档直接渲染。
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
import {
  elementRegistry,
  paginateElementSteps,
  resolveElementRegistry,
  SKIP_ELEMENT,
} from './element-registry'
import { describeError } from './errors'
import { expandFlowPage } from './flow-expand'
import { validateFollowBlocks } from './follow-block'
import { applyGroupVisibility } from './layer-groups'
import { getLayoutBounds } from './layout-bounds'
import { preparePageOverflow } from './overflow-expand'
import { getPageContentRect, resolvePageLayout } from './page-layout'
import { drainRenderSteps, runRenderSteps } from './render/render-task'
import { expandRepeatGroupSteps } from './repeat-expand'

/** 文档展开结果：展开后的文档与求值告警列表。 */
export interface ExpandResult {
  /** 展开后的独立文档副本（不回写原始模板）。 */
  document: PrintDocument
  /** 求值过程中的告警消息（如缺失绑定路径），已按来源去重。 */
  warnings: string[]
}

/**
 * 展开文档：以打印输入解析模板中的全部数据绑定，物化循环区块与跟随块并自动分页。
 *
 * @example
 * ```ts
 * const { document, warnings } = expandDocument(template, input)
 * ```
 */
export function expandDocument(
  template: PrintDocument,
  input: Record<string, unknown>,
  elements: ElementRegistry = elementRegistry,
): ExpandResult {
  return drainRenderSteps(expandDocumentSteps(template, input, elements, false))
}

/** 执行相同的文档展开顺序，但允许浏览器在布局边界响应取消。 */
export function expandDocumentForPreview(
  template: PrintDocument,
  input: Record<string, unknown>,
  elements: ElementRegistry,
  signal?: AbortSignal,
): Promise<ExpandResult> {
  return runRenderSteps(
    expandDocumentSteps(template, input, elements, true),
    signal,
  )
}

function* expandDocumentSteps(
  source: PrintDocument,
  input: Record<string, unknown>,
  elements: ElementRegistry,
  incremental: boolean,
): Generator<void, ExpandResult> {
  const template = applyGroupVisibility(source)
  validateFollowBlocks(template)
  const warnings = new WarningCollector()
  const bindings = createDocumentBindingSession(input)
  const context = bindings.context
  context.elements = elements
  const groups = template.repeatGroups ?? []
  const pages: PageNode[] = []
  for (const sourcePage of template.pages) {
    const follows = template.followBlocks?.some(
      (block) => block.pageId === sourcePage.id,
    )
    const { continuations, page, resolveNode } = preparePageOverflow(
      template,
      sourcePage,
      context,
      warnings,
      incremental && !follows,
    )
    const firstPageNumber = pages.length + 1
    const getPage = (draftIndex: number): PageLayout => {
      try {
        return resolveDocumentPageLayout(
          template,
          page,
          firstPageNumber + draftIndex,
        )
      } catch (error) {
        warnings.add(describeError(error))
        return resolvePageLayout(page)
      }
    }
    if (follows) {
      const drafts = expandFlowPage({
        context,
        document: template,
        getPage,
        page,
        resolveNode,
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
      pages.push(
        ...(yield* expandPage(
          page,
          groups,
          context,
          warnings,
          getPage,
          resolveNode,
          incremental,
        )),
      )
    }
    pages.push(...continuations)
    yield
  }
  const materialized = resolvePageTemplates(
    { ...template, pages },
    (node) => resolveElementNode(node, context, warnings),
    (message) => warnings.add(message),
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

/**
 * 展开单个页面：静态元素解析绑定后置于首页，循环区块依序向下展开，
 * 支持分页的静态元素（如表格）切片后的延续内容追加为后续草稿页。
 */
function* expandPage(
  page: PageNode,
  groups: RepeatGroup[],
  context: ReturnType<typeof createDataContext>,
  warnings: WarningCollector,
  getPage: (draftIndex: number) => PageLayout,
  resolveNode: (node: ElementNode) => ElementNode,
  incremental: boolean,
): Generator<void, PageNode[]> {
  getPageContentRect(getPage(0))
  const pageGroups = groups.filter((group) => group.pageId === page.id)
  const memberIds = new Set(pageGroups.flatMap((group) => group.elementIds))
  const staticElements = page.elements
    .filter((node) => !memberIds.has(node.id))
    .map(resolveNode)
  const registry = resolveElementRegistry(context)

  const drafts: PageDraft[] = [{ elements: [...staticElements] }]
  const cursor = { bottomY: 0, draftIndex: 0 }
  for (const group of pageGroups) {
    yield* expandGroup(drafts, group, page, context, warnings, cursor, getPage)
  }
  yield* paginateStaticElements(
    drafts,
    staticElements,
    getPage,
    warnings,
    registry,
    incremental,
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

/**
 * 对声明了分页能力的静态元素切片：首段留在首页原位，后续段各占一个追加的草稿页；
 * 返回 SKIP_ELEMENT 时从草稿中移除该元素（交由页面模板输出）。
 */
function* paginateStaticElements(
  drafts: PageDraft[],
  staticElements: ElementNode[],
  getPage: (draftIndex: number) => PageLayout,
  warnings: WarningCollector,
  elements: ElementRegistry,
  incremental: boolean,
): Generator<void> {
  const continuationChunks: ElementNode[] = []
  for (const node of staticElements) {
    const paginate = elements.get(node.type)?.paginate
    if (!paginate) {
      continue
    }
    const continuationStart = drafts.length + continuationChunks.length
    const getChunkPage = (chunkIndex: number): PageLayout => {
      return getPage(chunkIndex === 0 ? 0 : continuationStart + chunkIndex - 1)
    }
    const context: ElementPaginateContext = {
      getPage: getChunkPage,
      node,
      page: getPage(0),
      props: node.props,
      warnings,
    }
    const chunks = yield* paginateElementSteps(elements, context, incremental)
    yield
    if (chunks === SKIP_ELEMENT) {
      const nodeIndex = drafts[0].elements.findIndex(
        (entry) => entry.id === node.id,
      )
      if (nodeIndex >= 0) {
        drafts[0].elements.splice(nodeIndex, 1)
      }
      continue
    }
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

  const continuationDrafts: PageDraft[] = continuationChunks.map((chunk) => {
    return { elements: [chunk] }
  })

  // 表格延续页排在循环区块展开页之后（两者共存属少见场景，顺序从简）
  drafts.push(...continuationDrafts)
}

/**
 * 在输出草稿序列上展开一个循环区块。
 * 区块成员以设计时元素为原型（copy #0 保持原位），副本按方向平铺，
 * 当前页放不下时追加新草稿页，仅包含循环区块的展开内容。
 * cursor 记录前序区块铺到的位置（draftIndex + 该页已占用底部 Y），
 * 同页多个区块依序向下续排。
 */
function* expandGroup(
  drafts: PageDraft[],
  group: RepeatGroup,
  page: PageNode,
  context: ReturnType<typeof createDataContext>,
  warnings: WarningCollector,
  cursor: RepeatLayoutCursor,
  getPage: (draftIndex: number) => PageLayout,
): Generator<void> {
  const prototypes = page.elements.filter((node) =>
    group.elementIds.includes(node.id),
  )
  if (prototypes.length === 0) {
    return
  }

  const measured = getLayoutBounds(prototypes, resolveElementRegistry(context))
  if (!measured) {
    return
  }
  const placements = expandRepeatGroupSteps({
    bounds: measured,
    context,
    cursor: {
      ...cursor,
      draftIndex: Math.min(cursor.draftIndex, drafts.length - 1),
    },
    getPage,
    group,
    prototypes,
    warnings,
  })

  for (const placement of placements) {
    if (!placement) {
      yield
      continue
    }
    if (!drafts[placement.draftIndex]) {
      drafts.push({ elements: [] })
    }

    drafts[placement.draftIndex].elements.push(...placement.elements)
    cursor.bottomY = placement.bottomY
  }

  cursor.draftIndex = drafts.length - 1
}
