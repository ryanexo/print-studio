import type { FollowBlock, PrintDocument, RepeatGroup } from './types'

export interface LayoutReferences {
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
