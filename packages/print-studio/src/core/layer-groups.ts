import type {
  ElementGroup,
  GroupPresentation,
  PageNode,
  PrintDocument,
} from './types'

/** 持久化组的种类；组的成员和设置仍由各自的文档记录持有。 */
export type LayerGroupKind = 'elementGroup' | 'followBlock' | 'repeatGroup'

/** 统一的组身份。带类型的键避免不同集合中的 document ID 冲突。 */
export interface LayerGroup extends Pick<
  ElementGroup,
  'elementIds' | 'id' | 'name' | 'pageId' | 'parentId' | keyof GroupPresentation
> {
  kind: LayerGroupKind
  sourceId: string
}

/** 显示和选择使用的组键，不改写原有公开实体 ID。 */
export function layerGroupKey(kind: LayerGroupKind, id: string): string {
  return `${kind}:${id}`
}

/** 取组的真实文档记录，不复制成员数据。 */
export function findLayerGroupRecord(document: PrintDocument, key: string) {
  const [kind, ...id] = key.split(':')
  return groupRecords(document, kind)?.find(
    (group) => group.id === id.join(':'),
  )
}

function groupRecords(document: PrintDocument, kind: string) {
  switch (kind) {
    case 'elementGroup':
      return document.elementGroups
    case 'followBlock':
      return document.followBlocks
    case 'repeatGroup':
      return document.repeatGroups
  }
}

/** 取容器上的持久化组视图；普通组父级键也使用统一身份。 */
export function getLayerGroups(
  document: PrintDocument,
  pageId: string,
): LayerGroup[] {
  const kinds: LayerGroupKind[] = ['elementGroup', 'followBlock', 'repeatGroup']
  return kinds.flatMap((kind) =>
    (groupRecords(document, kind) ?? [])
      .filter((group) => group.pageId === pageId)
      .map((group) => {
        const parentId =
          'parentId' in group && typeof group.parentId === 'string'
            ? layerGroupKey('elementGroup', group.parentId)
            : undefined
        return {
          ...group,
          id: layerGroupKey(kind, group.id),
          kind,
          parentId,
          sourceId: group.id,
        }
      }),
  )
}

/** 取受组级状态约束的成员，不改变子项原有标志。 */
export function groupMemberFlags(
  document: PrintDocument,
  flag: 'locked' | 'visible',
): Set<string> {
  const groups = [
    document.elementGroups,
    document.followBlocks,
    document.repeatGroups,
  ]
  return new Set(
    groups.flatMap((entries) =>
      (entries ?? []).flatMap((group) =>
        (flag === 'visible' ? group.visible === false : group.locked === true)
          ? group.elementIds
          : [],
      ),
    ),
  )
}

/** 将组显隐应用到输出快照，保留树、跟随和分页使用的原始成员。 */
export function applyGroupVisibility(document: PrintDocument): PrintDocument {
  const hidden = groupMemberFlags(document, 'visible')
  if (!hidden.size) {
    return document
  }
  function apply(page: PageNode): PageNode {
    if (!page.elements.some((node) => node.visible && hidden.has(node.id))) {
      return page
    }
    return {
      ...page,
      elements: page.elements.map((node) =>
        node.visible && hidden.has(node.id)
          ? { ...node, visible: false }
          : node,
      ),
    }
  }
  return {
    ...document,
    pages: document.pages.map(apply),
    templates: document.templates?.map((template) => {
      return { ...template, page: apply(template.page) }
    }),
  }
}

/** 判断图层颜色是否为可持久化的六位十六进制色值。 */
export function isLayerGroupColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[\da-f]{6}$/i.test(value)
}

/** 恢复可选的组展示字段，忽略非法数据。 */
export function deserializeGroupPresentation(
  source: GroupPresentation,
): GroupPresentation {
  return {
    ...(isLayerGroupColor(source.color) ? { color: source.color } : {}),
    ...(source.locked === true ? { locked: true } : {}),
    ...(source.visible === false ? { visible: false } : {}),
  }
}

/** 重新选中整组副本；同一组成员不会另作为独立对象选中。 */
export function remapLayerSelection(
  targetIds: string[],
  created: string[],
  references: Map<string, string>,
  groups: LayerGroup[],
): string[] {
  const copied = new Set(targetIds.flatMap((id) => references.get(id) ?? []))
  const covered = new Set(
    groups
      .filter((group) => copied.has(group.id))
      .flatMap((group) => group.elementIds),
  )
  return [...copied, ...created.filter((id) => !covered.has(id))]
}

/** 检查现有普通图层组与新的成员范围是否交叉。 */
export function hasPartialElementGroupOverlap(
  document: PrintDocument,
  pageId: string,
  elementIds: string[],
): boolean {
  return (document.elementGroups ?? []).some(
    (group) =>
      group.pageId === pageId &&
      hasPartialGroupOverlap(group.elementIds, elementIds),
  )
}

/** 比较成员集合，忽略叠放顺序。 */
export function hasSameGroupMembers(
  first: string[],
  second: string[],
): boolean {
  const members = new Set(first)
  const other = new Set(second)
  return (
    members.size === other.size && [...other].every((id) => members.has(id))
  )
}

/** 检查新组成员是否会与其他组交叉，允许旧文档保持原状。 */
export function hasPartialGroupOverlap(
  first: string[],
  second: string[],
): boolean {
  const left = new Set(first)
  const right = new Set(second)
  return (
    first.some((id) => right.has(id)) &&
    first.some((id) => !right.has(id)) &&
    second.some((id) => !left.has(id))
  )
}
