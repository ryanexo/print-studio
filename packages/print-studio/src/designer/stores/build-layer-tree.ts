import type { GroupTreeNode } from '../../core/element-group'
import type { LayerGroup } from '../../core/layer-groups'
import type { ElementGroup, ElementNode, PageNode } from '../../core/types'

import { buildGroupTree, flattenGroupTree } from '../../core/element-group'

/** 为图层面板投影组树，不重排页面；交叉的旧区块显示为独立的分支。 */
export function buildLayerTree(
  page: PageNode,
  groups: LayerGroup[],
): GroupTreeNode[] {
  const hierarchy = groups
    .filter((group) => group.kind === 'elementGroup')
    .map((group) => {
      return { ...group }
    })
  const detached: LayerGroup[] = []
  const present = new Set(page.elements.map((node) => node.id))
  for (const group of groups) {
    if (group.kind === 'elementGroup') {
      continue
    }
    const ids = new Set(group.elementIds.filter((id) => present.has(id)))
    if (!ids.size) {
      continue
    }
    const containing = hierarchy.filter((other) =>
      [...ids].every((id) => other.elementIds.includes(id)),
    )
    if (
      hierarchy.some(
        (other) =>
          other.elementIds.some((id) => ids.has(id)) &&
          !containing.includes(other) &&
          !other.elementIds.every((id) => ids.has(id)),
      )
    ) {
      detached.push(group)
      continue
    }
    // 成员相同时保留已有普通组为父组；同尺寸普通组按实际嵌套取最深层。
    const parent = containing.find(
      (candidate) =>
        !containing.some((other) => other.parentId === candidate.id),
    )
    for (const other of hierarchy) {
      if (
        other.parentId === parent?.id &&
        other.elementIds.every((id) => ids.has(id))
      ) {
        other.parentId = group.id
      }
    }
    hierarchy.push({ ...group, parentId: parent?.id })
  }
  return [
    ...buildGroupTree(page, hierarchy),
    ...detached.map((group): GroupTreeNode => {
      return {
        children: page.elements
          .filter((node) => group.elementIds.includes(node.id))
          .map((node) => {
            return { kind: 'element' as const, node }
          }),
        group,
        kind: 'group',
      }
    }),
  ]
}

/** 应用明确的层级顺序操作，只挪动输入的成员，不收拢未操作的非连续组。 */
export function reorderLayerElements(
  page: PageNode,
  tree: GroupTreeNode[],
  moved: Set<string>,
): ElementNode[] {
  const desired = flattenGroupTree(tree)
  const order = page.elements.filter((entry) => !moved.has(entry.id))
  let next: ElementNode | undefined
  for (const node of [...desired].reverse()) {
    if (moved.has(node.id)) {
      order.splice(next ? order.indexOf(next) : order.length, 0, node)
    }
    next = node
  }
  return order
}

/** 提取普通组记录；动态组关联不可被层级拖拽隐式改写。 */
export function collectLayerTreeMembership(tree: GroupTreeNode[]) {
  const ordinary: ElementGroup[] = []
  const dynamic = new Map<string, string[]>()
  function visit(entries: GroupTreeNode[], parent?: string): void {
    for (const entry of entries) {
      if (entry.kind !== 'group') {
        continue
      }
      const { group } = entry
      const layer = group as LayerGroup
      const elementIds = flattenGroupTree(entry.children).map((node) => node.id)
      if (layer.kind === 'elementGroup') {
        const { kind: _kind, sourceId, ...data } = layer
        ordinary.push({ ...data, elementIds, id: sourceId, parentId: parent })
        visit(entry.children, sourceId)
      } else {
        dynamic.set(group.id, elementIds)
        visit(entry.children, parent)
      }
    }
  }
  visit(tree)
  return { dynamic, ordinary }
}
