import type { DataContext, WarningCollector } from './data-context'
import type { ElementRegistry } from './element-registry'
import type { PageLayout } from './page-layout'
import type { MaterializedPlacement } from './repeat-expand'
import type { RepeatLayoutCursor } from './repeat-layout'
import type {
  ElementNode,
  FollowBlock,
  LayoutTarget,
  PageNode,
  PrintDocument,
  RepeatGroup,
} from './types'

import { resolveElementNode } from './data-context'
import { cloneElement } from './document-model'
import {
  paginateElement,
  resolveElementRegistry,
  SKIP_ELEMENT,
} from './element-registry'
import { layoutTargetKey } from './follow-block'
import { translateNodePatch } from './geometry'
import { getElementLayoutBounds, getLayoutBounds } from './layout-bounds'
import { getPageContentRect } from './page-layout'
import { expandRepeatGroup } from './repeat-expand'

/** expandFlowPage 的选项。 */
interface FlowExpandContext {
  context: DataContext
  document: PrintDocument
  getPage: (draftIndex: number) => PageLayout
  page: PageNode
  resolveNode?: (node: ElementNode) => ElementNode
  warnings: WarningCollector
}

/** 流式排布的根项：循环区块或可分页元素，携带展开方法与设计起始 Y。 */
interface FlowRoot {
  expand: (cursor: RepeatLayoutCursor) => Iterable<MaterializedPlacement>
  target: LayoutTarget
  y: number
}

/**
 * 流式展开页面：把循环区块、跟随块与可分页元素按设计 Y 顺序串联排布，
 * 依序向下流动、页尾自动换页，跟随块挂接到目标落点之后；其余静态元素仅保留在首页。
 * 返回各输出页的元素列表（已按设计时元素顺序排序）。
 */
export function expandFlowPage(options: FlowExpandContext): ElementNode[][] {
  const { context, document, page, warnings } = options
  const groups = (document.repeatGroups ?? []).filter(
    (group) => group.pageId === page.id,
  )
  const blocks = (document.followBlocks ?? []).filter(
    (block) => block.pageId === page.id,
  )
  const memberIds = new Set(
    [...groups, ...blocks].flatMap((entry) => entry.elementIds),
  )
  const targetedIds = new Set(
    blocks
      .filter((block) => block.target.kind === 'element')
      .map((block) => block.target.id),
  )
  const resolved = page.elements
    .filter((node) => !memberIds.has(node.id))
    .map(
      (node) =>
        options.resolveNode?.(node) ??
        resolveElementNode(node, context, warnings),
    )
  const isFlowElement = (node: ElementNode): boolean => {
    const definition = resolveElementRegistry(context).get(node.type)
    return (
      targetedIds.has(node.id) ||
      Boolean(definition?.paginate && definition.canPaginate?.(node) !== false)
    )
  }
  const staticElements = resolved.filter((node) => !isFlowElement(node))
  const roots = createFlowRoots(options, groups, resolved.filter(isFlowElement))
  const drafts: ElementNode[][] = [[]]
  let cursor: RepeatLayoutCursor = { bottomY: 0, draftIndex: 0 }

  function append(placement: MaterializedPlacement): void {
    while (drafts.length <= placement.draftIndex) {
      drafts.push([])
    }
    drafts[placement.draftIndex].push(...placement.elements)
  }

  function complete(target: LayoutTarget, position: RepeatLayoutCursor): void {
    if (
      position.draftIndex > cursor.draftIndex ||
      (position.draftIndex === cursor.draftIndex &&
        position.bottomY > cursor.bottomY)
    ) {
      cursor = { ...position }
    }
    for (const block of blocks) {
      if (layoutTargetKey(block.target) !== layoutTargetKey(target)) {
        continue
      }
      const placement = placeFollowBlock(options, block, position)
      if (placement) {
        append(placement)
        complete({ id: block.id, kind: 'followBlock' }, placement)
      }
    }
  }

  for (const root of roots) {
    let end = { ...cursor, bottomY: Math.max(cursor.bottomY, root.y) }
    for (const placement of root.expand(cursor)) {
      append(placement)
      end = placement
    }
    complete(root.target, end)
  }

  const order = new Map(page.elements.map((node, index) => [node.id, index]))
  return drafts.map((nodes, index) => {
    const pageStaticElements = index === 0 ? staticElements : []

    return [
      ...pageStaticElements.map((node) => cloneElement(node)),
      ...nodes,
    ].sort(
      (first, second) =>
        (order.get(first.id) ?? 0) - (order.get(second.id) ?? 0),
    )
  })
}

/** 构建流式排布的根项：循环区块与可分页元素，按设计起始 Y 升序排列。 */
function createFlowRoots(
  options: FlowExpandContext,
  groups: RepeatGroup[],
  nodes: ElementNode[],
): FlowRoot[] {
  const registry = resolveElementRegistry(options.context)
  const roots: FlowRoot[] = []
  for (const group of groups) {
    const prototypes = options.page.elements.filter((node) =>
      group.elementIds.includes(node.id),
    )
    const bounds = getLayoutBounds(prototypes, registry)
    if (!bounds) {
      continue
    }
    roots.push({
      expand: (cursor) =>
        expandRepeatGroup({
          bounds,
          context: options.context,
          cursor,
          getPage: options.getPage,
          group,
          prototypes,
          warnings: options.warnings,
        }),
      target: { id: group.id, kind: 'repeatGroup' },
      y: bounds.y,
    })
  }
  for (const node of nodes) {
    const top = getElementLayoutBounds(node, registry).y
    roots.push({
      expand: (cursor) => placeFlowElement(options, node, top, cursor),
      target: { id: node.id, kind: 'element' },
      y: top,
    })
  }
  return roots.sort((first, second) => first.y - second.y)
}

/** 把跟随块成员平移到目标落点下方（间隔 gap），放不下时换页；成员横向保持原位。 */
function placeFollowBlock(
  options: FlowExpandContext,
  block: FollowBlock,
  target: RepeatLayoutCursor,
): MaterializedPlacement | undefined {
  const { context, getPage, page, warnings } = options
  const members = page.elements
    .filter((node) => block.elementIds.includes(node.id))
    .map(
      (node) =>
        options.resolveNode?.(node) ??
        resolveElementNode(node, context, warnings),
    )
  const bounds = getLayoutBounds(members, resolveElementRegistry(context))
  if (!bounds) {
    return
  }

  let draftIndex = target.draftIndex
  let content = getPageContentRect(getPage(draftIndex))
  let top = Math.max(content.y, target.bottomY + block.gap)
  if (top + bounds.height > content.y + content.height + 0.000001) {
    draftIndex += 1
    content = getPageContentRect(getPage(draftIndex))
    top = content.y
  }
  // 流式布局只沿纵向参考正文边界；横向沿用原始位置，放不下时允许溢出，不阻断渲染

  const elements = members.map((node) => {
    const copy = cloneElement(node)
    Object.assign(copy, translateNodePatch(copy, 0, top - bounds.y))
    const chunks = paginateElement(resolveElementRegistry(context), {
      getPage: () => getPage(draftIndex),
      node: copy,
      page: getPage(draftIndex),
      props: copy.props,
      warnings,
    })
    if (chunks === SKIP_ELEMENT) {
      copy.visible = false
      return copy
    }
    // 成员无法在单页内完整容纳时保持原样溢出，按整块输出
    if (chunks?.length === 1) {
      Object.assign(copy, {
        height: chunks[0].height,
        props: chunks[0].props,
      })
    }
    return copy
  })
  return { bottomY: top + bounds.height, draftIndex, elements }
}

/** 把单个可分页元素放到游标下方：支持分页的元素逐块产出，否则整块产出。 */
function* placeFlowElement(
  options: FlowExpandContext,
  source: ElementNode,
  top: number,
  cursor: RepeatLayoutCursor,
): Generator<MaterializedPlacement> {
  const { getPage, warnings } = options
  const node = cloneElement(source)
  const draftIndex = cursor.draftIndex
  Object.assign(
    node,
    translateNodePatch(node, 0, Math.max(0, cursor.bottomY - top)),
  )
  const registry = resolveElementRegistry(options.context)
  const chunks = paginateElement(registry, {
    getPage: (index) => getPage(draftIndex + index),
    node,
    page: getPage(draftIndex),
    props: node.props,
    warnings,
  })
  if (chunks === SKIP_ELEMENT) {
    return
  }
  if (!chunks?.length) {
    yield placeWholeElement(node, draftIndex, getPage, registry)
    return
  }

  for (const [index, chunk] of chunks.entries()) {
    if (chunk.height <= 0) {
      continue
    }
    const copy = cloneElement(node)
    Object.assign(
      copy,
      translateNodePatch(copy, 0, (chunk.y ?? node.y) - node.y),
      { height: chunk.height, props: chunk.props },
    )
    const bounds = getElementLayoutBounds(copy, registry)
    yield {
      bottomY: bounds.y + bounds.height,
      draftIndex: draftIndex + index,
      elements: [copy],
    }
  }
}

/** 整块放置元素：当前页放不下时移到下一页内容区顶部。 */
function placeWholeElement(
  node: ElementNode,
  draftIndex: number,
  getPage: (draftIndex: number) => PageLayout,
  registry: ElementRegistry,
): MaterializedPlacement {
  let content = getPageContentRect(getPage(draftIndex))
  let bounds = getElementLayoutBounds(node, registry)
  if (bounds.y + bounds.height > content.y + content.height + 0.000001) {
    draftIndex += 1
    content = getPageContentRect(getPage(draftIndex))
    Object.assign(node, translateNodePatch(node, 0, content.y - bounds.y))
    bounds = getElementLayoutBounds(node, registry)
  }
  return { bottomY: bounds.y + bounds.height, draftIndex, elements: [node] }
}
