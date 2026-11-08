import type { DataContext, WarningCollector } from './data-context'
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
import { resolveElementRegistry } from './element-registry'
import { layoutTargetKey } from './follow-block'
import { getLayoutBounds } from './follow-layout'
import { translateNodePatch } from './geometry'
import { createAvoidingPageResolver } from './page-avoidance'
import { getPageContentRect } from './page-layout'
import { expandRepeatGroup } from './repeat-expand'

interface FlowExpandContext {
  context: DataContext
  document: PrintDocument
  getPage: (draftIndex: number) => PageLayout
  page: PageNode
  warnings: WarningCollector
}

/** 流式布局内部上下文：附带需要被流式内容避让的每页重复元素 */
interface FlowLayoutContext extends FlowExpandContext {
  obstacles: ElementNode[]
}

interface FlowRoot {
  expand: (cursor: RepeatLayoutCursor) => Iterable<MaterializedPlacement>
  target: LayoutTarget
  y: number
}

export { getLayoutBounds } from './follow-layout'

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
    .map((node) => resolveElementNode(node, context, warnings))
  const isFlowElement = (node: ElementNode): boolean => {
    return (
      targetedIds.has(node.id) ||
      Boolean(resolveElementRegistry(context).get(node.type)?.paginate)
    )
  }
  const staticElements = resolved.filter((node) => !isFlowElement(node))
  const everyPageElements = staticElements.filter(
    (node) => node.repeatOnEveryPage === true,
  )
  const layout: FlowLayoutContext = { ...options, obstacles: everyPageElements }
  const roots = createFlowRoots(layout, groups, resolved.filter(isFlowElement))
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
      const placement = placeFollowBlock(layout, block, position)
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
    // 仅声明"每页显示"的元素出现在每个输出页，其余静态元素只留在所属页面（首个输出页）
    const pageStaticElements = index === 0 ? staticElements : everyPageElements

    return [
      ...pageStaticElements.map((node) => cloneElement(node)),
      ...nodes,
    ].sort(
      (first, second) =>
        (order.get(first.id) ?? 0) - (order.get(second.id) ?? 0),
    )
  })
}

function createFlowRoots(
  options: FlowLayoutContext,
  groups: RepeatGroup[],
  nodes: ElementNode[],
): FlowRoot[] {
  const roots: FlowRoot[] = []
  for (const group of groups) {
    const prototypes = options.page.elements.filter((node) =>
      group.elementIds.includes(node.id),
    )
    const bounds = getLayoutBounds(prototypes)
    if (!bounds) {
      continue
    }
    roots.push({
      expand: (cursor) =>
        expandRepeatGroup({
          bounds,
          context: options.context,
          cursor,
          getPage: createAvoidingPageResolver(
            options.getPage,
            options.obstacles,
            bounds,
          ),
          group,
          prototypes,
          warnings: options.warnings,
        }),
      target: { id: group.id, kind: 'repeatGroup' },
      y: bounds.y,
    })
  }
  for (const node of nodes) {
    roots.push({
      expand: (cursor) => placeFlowElement(options, node, cursor),
      target: { id: node.id, kind: 'element' },
      y: node.y,
    })
  }
  return roots.sort((first, second) => first.y - second.y)
}

function placeFollowBlock(
  options: FlowLayoutContext,
  block: FollowBlock,
  target: RepeatLayoutCursor,
): MaterializedPlacement | undefined {
  const { context, page, warnings } = options
  const members = page.elements
    .filter((node) => block.elementIds.includes(node.id))
    .map((node) => resolveElementNode(node, context, warnings))
  const bounds = getLayoutBounds(members)
  if (!bounds) {
    return
  }
  const getPage = createAvoidingPageResolver(
    options.getPage,
    options.obstacles,
    bounds,
  )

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
    const chunks = resolveElementRegistry(context)
      .get(copy.type)
      ?.paginate?.({
        getPage: () => getPage(draftIndex),
        node: copy,
        page: getPage(draftIndex),
        props: copy.props,
        warnings,
      })
    // 成员无法在单页内完整容纳时保持原样溢出，不再分块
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

function* placeFlowElement(
  options: FlowLayoutContext,
  source: ElementNode,
  cursor: RepeatLayoutCursor,
): Generator<MaterializedPlacement> {
  const { warnings } = options
  const node = cloneElement(source)
  const getPage = createAvoidingPageResolver(
    options.getPage,
    options.obstacles,
    { width: node.width, x: node.x, y: node.y },
  )
  const paginate = resolveElementRegistry(options.context).get(
    node.type,
  )?.paginate
  const draftIndex = cursor.draftIndex
  Object.assign(
    node,
    translateNodePatch(node, 0, Math.max(node.y, cursor.bottomY) - node.y),
  )
  const chunks = paginate?.({
    getPage: (index) => getPage(draftIndex + index),
    node,
    page: getPage(draftIndex),
    props: node.props,
    warnings,
  })
  if (!chunks?.length) {
    yield placeWholeElement(node, draftIndex, getPage)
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
    yield {
      bottomY: copy.y + copy.height,
      draftIndex: draftIndex + index,
      elements: [copy],
    }
  }
}

function placeWholeElement(
  node: ElementNode,
  draftIndex: number,
  getPage: (draftIndex: number) => PageLayout,
): MaterializedPlacement {
  let content = getPageContentRect(getPage(draftIndex))
  let bounds = getLayoutBounds([node])
  if (!bounds) {
    throw new Error(`Missing element bounds: ${node.id}`)
  }
  if (bounds.y + bounds.height > content.y + content.height + 0.000001) {
    draftIndex += 1
    content = getPageContentRect(getPage(draftIndex))
    Object.assign(node, translateNodePatch(node, 0, content.y - bounds.y))
    bounds = getLayoutBounds([node]) ?? bounds
  }
  return { bottomY: bounds.y + bounds.height, draftIndex, elements: [node] }
}
