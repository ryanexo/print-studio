import type {
  ElementGroup,
  FollowBlock,
  PrintDocument,
  RepeatGroup,
} from './types'

import { pruneElementGroups } from './element-group'

/** 与一组元素关联的跨元素布局结构快照：元素组、跟随块与循环区块。 */
export interface LayoutReferences {
  /** 完全由目标元素构成的元素组（图层组）。 */
  elementGroups: ElementGroup[]
  /** 完全由目标元素构成的跟随块。 */
  followBlocks: FollowBlock[]
  /** 完全由目标元素构成的循环区块。 */
  repeatGroups: RepeatGroup[]
}

/** 从文档中摘取完全由指定元素构成的布局引用（深拷贝），供复制元素时随行携带。 */
export function captureLayoutReferences(
  document: PrintDocument,
  elementIds: string[],
): LayoutReferences {
  const ids = new Set(elementIds)
  return JSON.parse(
    JSON.stringify({
      elementGroups: (document.elementGroups ?? []).filter((group) =>
        group.elementIds.every((id) => ids.has(id)),
      ),
      followBlocks: (document.followBlocks ?? []).filter((block) =>
        block.elementIds.every((id) => ids.has(id)),
      ),
      repeatGroups: (document.repeatGroups ?? []).filter((group) =>
        group.elementIds.every((id) => ids.has(id)),
      ),
    }),
  )
}

/**
 * 把捕获的布局引用写入目标文档：各结构 id 重新生成，成员元素与跟随块目标
 * 按 `elementIds` / 各 id 映射重定向到目标页面；目标链断裂的跟随块被丢弃。
 *
 * @param elementIds 原元素 id → 新元素 id 的映射
 * @param pageId 副本落在的目标页面
 * @param createId 新 id 工厂
 */
export function copyLayoutReferences(
  document: PrintDocument,
  references: LayoutReferences,
  elementIds: Map<string, string>,
  pageId: string,
  createId: (prefix: string) => string,
): void {
  function mappedId(mapping: Map<string, string>, id: string): string {
    const value = mapping.get(id)
    if (!value) {
      throw new Error(`Missing copied layout reference: ${id}`)
    }
    return value
  }

  const groupIds = new Map(
    references.repeatGroups.map((group) => [group.id, createId('group')]),
  )
  const blockIds = new Map(
    references.followBlocks.map((block) => [block.id, createId('follow')]),
  )
  const copiedGroups = references.repeatGroups.map((group) => {
    return {
      ...group,
      elementIds: group.elementIds.map((id) => mappedId(elementIds, id)),
      id: mappedId(groupIds, group.id),
      pageId,
    }
  })
  const copiedBlocks: FollowBlock[] = []
  for (const block of references.followBlocks) {
    let targetId: string | undefined
    if (block.target.kind === 'element') {
      targetId = elementIds.get(block.target.id)
    } else if (block.target.kind === 'repeatGroup') {
      targetId = groupIds.get(block.target.id)
    } else {
      targetId = blockIds.get(block.target.id)
    }
    if (!targetId) {
      continue
    }
    copiedBlocks.push({
      ...block,
      elementIds: block.elementIds.map((id) => mappedId(elementIds, id)),
      id: mappedId(blockIds, block.id),
      pageId,
      target: { ...block.target, id: targetId },
    })
  }
  const validIds = new Set(copiedBlocks.map((block) => block.id))
  let changed = true
  while (changed) {
    changed = false
    for (const block of copiedBlocks) {
      if (
        validIds.has(block.id) &&
        block.target.kind === 'followBlock' &&
        !validIds.has(block.target.id)
      ) {
        validIds.delete(block.id)
        changed = true
      }
    }
  }
  copyElementGroupReferences(
    document,
    references.elementGroups ?? [],
    elementIds,
    pageId,
    createId,
  )
  if (copiedGroups.length > 0) {
    document.repeatGroups = [...(document.repeatGroups ?? []), ...copiedGroups]
  }
  if (validIds.size > 0) {
    document.followBlocks = [
      ...(document.followBlocks ?? []),
      ...copiedBlocks.filter((block) => validIds.has(block.id)),
    ]
  }
}

/** 复制元素组：成员与父子关系映射到新元素；复制后不连续的组由修复逻辑剔除 */
function copyElementGroupReferences(
  document: PrintDocument,
  groups: ElementGroup[],
  elementIds: Map<string, string>,
  pageId: string,
  createId: (prefix: string) => string,
): void {
  if (groups.length === 0) {
    return
  }

  const groupIds = new Map(
    groups.map((group) => [group.id, createId('layer-group')]),
  )
  const copied: ElementGroup[] = []
  for (const group of groups) {
    const mappedIds = group.elementIds
      .map((id) => elementIds.get(id))
      .filter((id): id is string => id !== undefined)
    const copy: ElementGroup = {
      ...group,
      elementIds: mappedIds,
      id: groupIds.get(group.id) ?? group.id,
      pageId,
    }
    delete copy.parentId
    const parentId = group.parentId ? groupIds.get(group.parentId) : undefined
    if (parentId) {
      copy.parentId = parentId
    }
    copied.push(copy)
  }

  document.elementGroups = [...(document.elementGroups ?? []), ...copied]
  pruneElementGroups(document)
}
