/**
 * 元素组（图层组）：与框架、图层面板无关的通用分组机制。
 *
 * 元素仍然以扁平数组存放在容器（页面 / 页面模板容器）里，分组只是叠加在其上的
 * 成员关系层。约束只有两条，由本模块的纯函数维护：
 *  - 组的成员在容器 elements 中连续排列；
 *  - 组之间要么嵌套要么互不相交（laminar）。
 * 任何需要「把元素组织到一起」的功能（如图层面板）复用这里的树操作。
 */

import type {
  ElementGroup,
  ElementNode,
  PageNode,
  PrintDocument,
} from './types'

import { trans } from '../locales/runtime'
import { iterateElementContainers } from './document-model'

/** 分组树节点：元素叶子或组节点。 */
export type GroupTreeNode = GroupTreeElement | GroupTreeGroup

/** 分组树中的元素叶子。 */
export interface GroupTreeElement {
  /** 节点种类标记：元素叶子。 */
  kind: 'element'
  /** 叶子对应的元素节点。 */
  node: ElementNode
}

/** 分组树中的组节点。 */
export interface GroupTreeGroup {
  /** 子节点，顺序与 elements 一致：索引 0 在最底层 */
  children: GroupTreeNode[]
  /** 组节点对应的元素组定义。 */
  group: ElementGroup
  /** 节点种类标记：组。 */
  kind: 'group'
}

/** 树节点的定位键：元素或组 id。 */
export interface GroupTreeKey {
  /** 元素或组的 id。 */
  id: string
  /** 键指向的节点种类。 */
  kind: 'element' | 'group'
}

/** 节点移动的落点：锚点上方、下方或组内（仅锚点为组时可用）。 */
export type GroupMovePlacement = 'above' | 'below' | 'inside'

/** 图层面板等展示用的行：自上而下，含缩进层级 */
export type GroupDisplayRow =
  | {
      /** 行的缩进层级，根级为 0。 */
      depth: number
      /** 组行对应的元素组定义。 */
      group: ElementGroup
      /** 行种类标记：组。 */
      kind: 'group'
      /** 父组 id；根级行缺省。 */
      parentId?: string
    }
  | {
      /** 行的缩进层级，根级为 0。 */
      depth: number
      /** 行种类标记：元素。 */
      kind: 'element'
      /** 行对应的元素节点。 */
      node: ElementNode
      /** 父组 id；根级行缺省。 */
      parentId?: string
    }

/** 叠放调整模式：置顶 / 置底（edge）或相对偏移（offset）。 */
export type GroupReorderMode =
  | {
      /** 叠放目标边缘：`front` 置顶，`back` 置底。 */
      edge: 'back' | 'front'
    }
  | {
      /** 相对当前位置移动的步数，正值朝顶层方向。 */
      offset: number
    }

/* ------------------------------------------------------------------ */
/* 校验与修复                                                          */
/* ------------------------------------------------------------------ */

function isContiguous(container: PageNode, elementIds: string[]): boolean {
  const indexes = elementIds.map((id) =>
    container.elements.findIndex((node) => node.id === id),
  )
  if (indexes.some((index) => index < 0)) {
    return false
  }
  return Math.max(...indexes) - Math.min(...indexes) + 1 === indexes.length
}

function hasParentCycle(
  group: ElementGroup,
  byId: Map<string, ElementGroup>,
): boolean {
  const visited = new Set<string>([group.id])
  let current = group.parentId ? byId.get(group.parentId) : undefined
  while (current) {
    if (visited.has(current.id)) {
      return true
    }
    visited.add(current.id)
    current = current.parentId ? byId.get(current.parentId) : undefined
  }
  return false
}

function withoutParent(group: ElementGroup): ElementGroup {
  const copy = { ...group }
  delete copy.parentId
  return copy
}

/**
 * 清洗单容器的组集合：剔除成员缺失、不连续的组，并迭代剔除父组缺失、成环、
 * 越出父组或同级相交的组；被剔除组的子组改挂到存活的最近祖先上。
 */
function normalizeContainerGroups(
  container: PageNode,
  groups: ElementGroup[],
): ElementGroup[] {
  const present = new Set(container.elements.map((node) => node.id))
  const seen = new Set<string>()
  let candidates: ElementGroup[] = []
  for (const group of groups) {
    if (seen.has(group.id)) {
      continue
    }
    seen.add(group.id)
    const elementIds = [...new Set(group.elementIds)].filter((id) =>
      present.has(id),
    )
    if (elementIds.length === 0 || !isContiguous(container, elementIds)) {
      continue
    }
    candidates.push({ ...group, elementIds })
  }

  // 反复剔除非法组：父组缺失 / 成环 / 成员越出父组 / 同级相交
  let changed = true
  while (changed) {
    changed = false
    const byId = new Map(candidates.map((group) => [group.id, group]))
    const next: ElementGroup[] = []
    const siblingMembers = new Map<string, Set<string>>()
    for (const group of candidates) {
      const parent = group.parentId ? byId.get(group.parentId) : undefined
      let valid = true
      if (group.parentId && (!parent || hasParentCycle(group, byId))) {
        valid = false
      } else if (parent) {
        const parentMembers = new Set(parent.elementIds)
        valid = group.elementIds.every((id) => parentMembers.has(id))
      }
      const levelKey = group.parentId ?? ''
      const occupied = siblingMembers.get(levelKey) ?? new Set<string>()
      if (valid && group.elementIds.some((id) => occupied.has(id))) {
        valid = false
      }
      if (!valid) {
        changed = true
        continue
      }
      for (const id of group.elementIds) {
        occupied.add(id)
      }
      siblingMembers.set(levelKey, occupied)
      next.push(group)
    }
    // 被剔除的组：子组改挂到存活的最近祖先上，避免连带丢失
    const aliveIds = new Set(next.map((group) => group.id))
    candidates = next.map((group) => {
      if (!group.parentId || aliveIds.has(group.parentId)) {
        return group
      }
      return withoutParent(group)
    })
  }

  return candidates
}

/**
 * 修复文档内所有元素组：剔除已不存在的成员、空组及违反连续 / 嵌套约束的组。
 * 元素删除、页面删除、文档载入、复制粘贴后调用，保证组数据始终自洽。
 */
export function pruneElementGroups(document: PrintDocument): void {
  if (!document.elementGroups || document.elementGroups.length === 0) {
    return
  }

  const result: ElementGroup[] = []
  for (const container of iterateElementContainers(document)) {
    const owned = document.elementGroups.filter(
      (group) => group.pageId === container.id,
    )
    result.push(...normalizeContainerGroups(container, owned))
  }
  document.elementGroups = result
}

/* ------------------------------------------------------------------ */
/* 树：构建 / 还原                                                      */
/* ------------------------------------------------------------------ */

function groupDepth(
  group: ElementGroup,
  byId: Map<string, ElementGroup>,
): number {
  let depth = 0
  let current = group.parentId ? byId.get(group.parentId) : undefined
  while (current) {
    depth += 1
    current = current.parentId ? byId.get(current.parentId) : undefined
  }
  return depth
}

/** 由容器元素与其元素组构建可变的分组树（每次调用返回全新的节点，可随意修改） */
export function buildGroupTree(
  container: PageNode,
  groups: ElementGroup[],
): GroupTreeNode[] {
  const own = groups.filter((group) => group.pageId === container.id)
  const byId = new Map(own.map((group) => [group.id, group]))
  const innermostByElement = new Map<string, ElementGroup>()
  for (const group of own) {
    const depth = groupDepth(group, byId)
    for (const id of group.elementIds) {
      const current = innermostByElement.get(id)
      if (!current || groupDepth(current, byId) < depth) {
        innermostByElement.set(id, group)
      }
    }
  }

  const root: GroupTreeNode[] = []
  const stack: GroupTreeGroup[] = []
  for (const node of container.elements) {
    const chain: ElementGroup[] = []
    let current = innermostByElement.get(node.id)
    while (current) {
      chain.unshift(current)
      current = current.parentId ? byId.get(current.parentId) : undefined
    }

    let shared = 0
    while (
      shared < stack.length &&
      shared < chain.length &&
      stack[shared].group.id === chain[shared].id
    ) {
      shared += 1
    }
    stack.length = shared
    for (const group of chain.slice(shared)) {
      const created: GroupTreeGroup = { children: [], group, kind: 'group' }
      const siblings =
        stack.length > 0 ? stack[stack.length - 1].children : root
      siblings.push(created)
      stack.push(created)
    }

    const siblings = stack.length > 0 ? stack[stack.length - 1].children : root
    siblings.push({ kind: 'element', node })
  }

  return root
}

/** 树中全部元素，按叠放顺序（底 → 顶） */
export function flattenGroupTree(tree: GroupTreeNode[]): ElementNode[] {
  const result: ElementNode[] = []
  for (const entry of tree) {
    if (entry.kind === 'element') {
      result.push(entry.node)
    } else {
      result.push(...flattenGroupTree(entry.children))
    }
  }
  return result
}

/** 从树中收集组定义：成员扁平化，子组按树层级重建父子关系。 */
function collectGroups(
  tree: GroupTreeNode[],
  parentId: string | undefined,
  output: ElementGroup[],
): void {
  for (const entry of tree) {
    if (entry.kind !== 'group') {
      continue
    }
    const elementIds = flattenGroupTree(entry.children).map((node) => node.id)
    if (elementIds.length === 0) {
      continue
    }
    const next: ElementGroup = { ...withoutParent(entry.group), elementIds }
    if (parentId) {
      next.parentId = parentId
    }
    output.push(next)
    collectGroups(entry.children, entry.group.id, output)
  }
}

/** 把（修改后的）分组树写回文档：容器元素顺序与该容器的元素组同步更新 */
export function applyGroupTree(
  document: PrintDocument,
  container: PageNode,
  tree: GroupTreeNode[],
): void {
  container.elements = flattenGroupTree(tree)

  const groups: ElementGroup[] = []
  collectGroups(tree, undefined, groups)
  const others = (document.elementGroups ?? []).filter(
    (group) => group.pageId !== container.id,
  )
  document.elementGroups = [...others, ...groups]
}

/* ------------------------------------------------------------------ */
/* 树：查询                                                             */
/* ------------------------------------------------------------------ */

interface TreeLocation {
  index: number
  parent: GroupTreeGroup | null
  siblings: GroupTreeNode[]
}

function nodeKey(entry: GroupTreeNode): GroupTreeKey {
  if (entry.kind === 'element') {
    return { id: entry.node.id, kind: 'element' }
  }
  return { id: entry.group.id, kind: 'group' }
}

function matchesKey(entry: GroupTreeNode, key: GroupTreeKey): boolean {
  const current = nodeKey(entry)
  return current.kind === key.kind && current.id === key.id
}

/** 在树中定位节点，返回索引、父组与兄弟数组；未找到返回 null。 */
function locate(
  siblings: GroupTreeNode[],
  key: GroupTreeKey,
  parent: GroupTreeGroup | null = null,
): null | TreeLocation {
  for (const [index, entry] of siblings.entries()) {
    if (matchesKey(entry, key)) {
      return { index, parent, siblings }
    }
    if (entry.kind === 'group') {
      const found = locate(entry.children, key, entry)
      if (found) {
        return found
      }
    }
  }
  return null
}

function leafIds(entry: GroupTreeNode): string[] {
  if (entry.kind === 'element') {
    return [entry.node.id]
  }
  return flattenGroupTree(entry.children).map((node) => node.id)
}

function containsKey(entry: GroupTreeNode, key: GroupTreeKey): boolean {
  if (matchesKey(entry, key)) {
    return true
  }
  if (entry.kind === 'element') {
    return false
  }
  return entry.children.some((child) => containsKey(child, key))
}

/** 元素的祖先组链，自外向内 */
function ancestorChain(
  tree: GroupTreeNode[],
  elementId: string,
): GroupTreeGroup[] {
  for (const entry of tree) {
    if (entry.kind === 'element') {
      if (entry.node.id === elementId) {
        return []
      }
      continue
    }
    const inner = ancestorChain(entry.children, elementId)
    if (inner.length > 0 || leafIds(entry).includes(elementId)) {
      return [entry, ...inner]
    }
  }
  return []
}

/** 包含全部给定元素的最内层组（无则 undefined） */
export function findCommonGroup(
  tree: GroupTreeNode[],
  elementIds: string[],
): ElementGroup | undefined {
  if (elementIds.length === 0) {
    return undefined
  }
  const chains = elementIds.map((id) => ancestorChain(tree, id))
  const first = chains[0]
  let shared: GroupTreeGroup | undefined
  for (const [depth, candidate] of first.entries()) {
    const everyone = chains.every(
      (chain) => chain[depth]?.group.id === candidate.group.id,
    )
    if (!everyone) {
      break
    }
    shared = candidate
  }
  return shared?.group
}

/* ------------------------------------------------------------------ */
/* 树：编辑操作（直接修改传入的树，返回是否产生变化）                       */
/* ------------------------------------------------------------------ */

function pruneEmptyNodes(tree: GroupTreeNode[]): void {
  for (let index = tree.length - 1; index >= 0; index -= 1) {
    const entry = tree[index]
    if (entry.kind !== 'group') {
      continue
    }
    pruneEmptyNodes(entry.children)
    if (entry.children.length === 0) {
      tree.splice(index, 1)
    }
  }
}

/**
 * 把元素编为一个新组。新组落在所选元素最内层公共父级中，位置取最靠上的成员处；
 * 选中了组的部分成员时，整组一并纳入（保持组的完整性）。
 */
export function groupTreeElements(
  tree: GroupTreeNode[],
  elementIds: string[],
  group: ElementGroup,
): boolean {
  const ids = [...new Set(elementIds)]
  if (ids.length === 0) {
    return false
  }

  const chains = ids.map((id) => ancestorChain(tree, id))
  let commonDepth = 0
  while (
    chains.every(
      (chain) =>
        chain[commonDepth] !== undefined &&
        chain[commonDepth].group.id === chains[0][commonDepth]?.group.id,
    )
  ) {
    commonDepth += 1
  }
  const ancestor = commonDepth > 0 ? chains[0][commonDepth - 1] : null
  const siblings = ancestor ? ancestor.children : tree

  const unitIndexes = new Set<number>()
  for (const [position, id] of ids.entries()) {
    const chain = chains[position]
    const unit = chain[commonDepth]
    const key: GroupTreeKey = unit
      ? { id: unit.group.id, kind: 'group' }
      : { id, kind: 'element' }
    const index = siblings.findIndex((entry) => matchesKey(entry, key))
    if (index >= 0) {
      unitIndexes.add(index)
    }
  }
  if (unitIndexes.size === 0) {
    return false
  }
  // 公共父级的全部子节点恰好是所选内容：再包一层没有意义
  if (ancestor && unitIndexes.size === siblings.length) {
    return false
  }

  const ordered = [...unitIndexes].sort((a, b) => a - b)
  const topIndex = ordered[ordered.length - 1]
  const children = ordered.map((index) => siblings[index])
  for (const index of [...ordered].reverse()) {
    siblings.splice(index, 1)
  }
  siblings.splice(topIndex - ordered.length + 1, 0, {
    children,
    group,
    kind: 'group',
  })
  return true
}

/** 解散组：成员原位提升到父级，叠放顺序不变 */
export function ungroupTreeNode(
  tree: GroupTreeNode[],
  groupId: string,
): boolean {
  const location = locate(tree, { id: groupId, kind: 'group' })
  if (!location) {
    return false
  }
  const entry = location.siblings[location.index]
  if (entry.kind !== 'group') {
    return false
  }
  location.siblings.splice(location.index, 1, ...entry.children)
  return true
}

/** 按节点的树先序位置对键排序。 */
function sortByTreeOrder(
  tree: GroupTreeNode[],
  keys: GroupTreeKey[],
): GroupTreeKey[] {
  const order: GroupTreeKey[] = []
  function walk(nodes: GroupTreeNode[]): void {
    for (const entry of nodes) {
      order.push(nodeKey(entry))
      if (entry.kind === 'group') {
        walk(entry.children)
      }
    }
  }
  walk(tree)
  const position = (key: GroupTreeKey): number =>
    order.findIndex((item) => item.kind === key.kind && item.id === key.id)
  return [...keys].sort((a, b) => position(a) - position(b))
}

/**
 * 把一批节点（元素或组）移动到锚点节点的上方 / 下方，或放进锚点组的最顶层。
 * 落点成为锚点所在级别的成员，因此拖进组 / 拖出组都由落点自然决定。
 * 锚点位于被移动节点内部时拒绝（返回 false）。
 */
export function moveTreeNodes(
  tree: GroupTreeNode[],
  movingKeys: GroupTreeKey[],
  anchor: GroupTreeKey,
  placement: GroupMovePlacement,
): boolean {
  const sorted = sortByTreeOrder(tree, movingKeys)
  const roots: GroupTreeNode[] = []
  for (const key of sorted) {
    const location = locate(tree, key)
    if (!location) {
      continue
    }
    const entry = location.siblings[location.index]
    const covered = roots.some((root) => containsKey(root, key))
    if (!covered) {
      roots.push(entry)
    }
  }
  if (roots.length === 0 || roots.some((root) => containsKey(root, anchor))) {
    return false
  }
  if (placement === 'inside' && anchor.kind !== 'group') {
    return false
  }

  for (const root of roots) {
    const location = locate(tree, nodeKey(root))
    location?.siblings.splice(location.index, 1)
  }

  const target = locate(tree, anchor)
  if (!target) {
    return false
  }
  const anchorNode = target.siblings[target.index]
  if (placement === 'inside' && anchorNode.kind === 'group') {
    anchorNode.children.push(...roots)
  } else if (placement === 'above') {
    target.siblings.splice(target.index + 1, 0, ...roots)
  } else {
    target.siblings.splice(target.index, 0, ...roots)
  }

  pruneEmptyNodes(tree)
  return true
}

/** 选区对应的移动单元：成员被全部选中的组整体作为一个单元，否则按元素计 */
function collectSelectionUnits(
  tree: GroupTreeNode[],
  selected: Set<string>,
): GroupTreeKey[] {
  const units: GroupTreeKey[] = []
  for (const entry of tree) {
    if (entry.kind === 'element') {
      if (selected.has(entry.node.id)) {
        units.push(nodeKey(entry))
      }
      continue
    }
    const ids = leafIds(entry)
    if (ids.length > 0 && ids.every((id) => selected.has(id))) {
      units.push(nodeKey(entry))
    } else {
      units.push(...collectSelectionUnits(entry.children, selected))
    }
  }
  return units
}

function resolveReorderTarget(
  mode: GroupReorderMode,
  index: number,
  count: number,
): number {
  if ('edge' in mode) {
    return mode.edge === 'front' ? count - 1 : 0
  }
  return Math.min(Math.max(index + mode.offset, 0), count - 1)
}

/**
 * 调整叠放顺序：每个单元只在自己所在的级别内移动（不会因为上移 / 下移而跳出组），
 * 经过其他组时把该组视作一个整体越过。
 */
export function reorderTreeUnits(
  tree: GroupTreeNode[],
  selectedIds: string[],
  mode: GroupReorderMode,
): boolean {
  const selected = new Set(selectedIds)
  const units = collectSelectionUnits(tree, selected)
  if (units.length === 0) {
    return false
  }

  // 先移动「前进方向」上的单元，避免相互挤占；置顶 / 置底按成员原顺序依次落位
  const topFirst = 'edge' in mode ? mode.edge === 'back' : mode.offset > 0
  const ordered = topFirst ? [...units].reverse() : units

  let changed = false
  for (const key of ordered) {
    const location = locate(tree, key)
    if (!location) {
      continue
    }
    const { index, siblings } = location
    const target = resolveReorderTarget(mode, index, siblings.length)
    if (target === index) {
      continue
    }
    const [entry] = siblings.splice(index, 1)
    siblings.splice(target, 0, entry)
    changed = true
  }
  return changed
}

/* ------------------------------------------------------------------ */
/* 展示与命名                                                           */
/* ------------------------------------------------------------------ */

/**
 * 展开分组树为自上而下的展示行；折叠的组只保留组行，隐藏其全部后代。
 */
export function buildGroupDisplayRows(
  tree: GroupTreeNode[],
  isCollapsed: (groupId: string) => boolean,
): GroupDisplayRow[] {
  const rows: GroupDisplayRow[] = []

  function walk(
    nodes: GroupTreeNode[],
    depth: number,
    parentId: string | undefined,
  ): void {
    for (const entry of [...nodes].reverse()) {
      if (entry.kind === 'element') {
        rows.push({ depth, kind: 'element', node: entry.node, parentId })
        continue
      }
      rows.push({ depth, group: entry.group, kind: 'group', parentId })
      if (!isCollapsed(entry.group.id)) {
        walk(entry.children, depth + 1, entry.group.id)
      }
    }
  }

  walk(tree, 0, undefined)
  return rows
}

/** 创建空元素组：默认名称按容器内已有组数编号，`createId` 注入 id 工厂。 */
export function createElementGroup(
  document: PrintDocument,
  pageId: string,
  createId: (prefix: string) => string,
  name?: string,
): ElementGroup {
  const count = (document.elementGroups ?? []).filter(
    (group) => group.pageId === pageId,
  ).length
  return {
    elementIds: [],
    id: createId('layer-group'),
    name:
      name ??
      trans('core.elementGroup.numberedName', { groupNumber: count + 1 }),
    pageId,
  }
}

/** 获取指定容器的全部元素组。 */
export function getContainerGroups(
  document: PrintDocument,
  containerId: string,
): ElementGroup[] {
  return (document.elementGroups ?? []).filter(
    (group) => group.pageId === containerId,
  )
}

/** 宽容恢复持久化的元素组：只做结构清洗，约束修复交给 pruneElementGroups */
export function deserializeElementGroups(raw: unknown): ElementGroup[] {
  if (!Array.isArray(raw)) {
    return []
  }
  const result: ElementGroup[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') {
      continue
    }
    const source = item as Partial<ElementGroup>
    if (
      typeof source.id !== 'string' ||
      typeof source.pageId !== 'string' ||
      !Array.isArray(source.elementIds)
    ) {
      continue
    }
    const group: ElementGroup = {
      elementIds: source.elementIds.filter((id) => typeof id === 'string'),
      id: source.id,
      name:
        typeof source.name === 'string' && source.name
          ? source.name
          : trans('core.elementGroup.defaultName'),
      pageId: source.pageId,
    }
    if (typeof source.parentId === 'string' && source.parentId) {
      group.parentId = source.parentId
    }
    result.push(group)
  }
  return result
}
