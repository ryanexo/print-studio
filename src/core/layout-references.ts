import type {
  ElementGroup,
  FollowBlock,
  PrintDocument,
  RepeatGroup,
} from './types'

import { pruneElementGroups } from './element-group'

export interface LayoutReferences {
  elementGroups: ElementGroup[]
  followBlocks: FollowBlock[]
  repeatGroups: RepeatGroup[]
}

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
