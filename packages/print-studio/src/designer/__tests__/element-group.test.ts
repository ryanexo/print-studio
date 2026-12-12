// @vitest-environment jsdom
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { deserializeDocument } from '../../core/document-model'
import { computeFollowLayout } from '../../core/follow-layout'
import { applyGroupVisibility, layerGroupKey } from '../../core/layer-groups'
import { registerBuiltinElements } from '../../elements'
import { useEditorStore } from '../stores/editor-store'

function setup() {
  const store = useEditorStore()
  store.document.create()
  store.history.reset()
  const page = store.scope.active
  store.element.removeIds(page.elements.map((node) => node.id))
  const ids: string[] = []
  for (let index = 0; index < 5; index += 1) {
    const node = store.element.add('rect', { name: `e${index}` })
    if (!node) {
      throw new Error('Missing element')
    }
    ids.push(node.id)
  }
  return { ids, page, store }
}

function order(store: ReturnType<typeof useEditorStore>): string[] {
  return store.scope.active.elements.map((node) => node.name)
}

beforeEach(() => {
  registerBuiltinElements()
  vi.useFakeTimers()
  localStorage.clear()
  setActivePinia(createPinia())
})

describe('element groups', () => {
  it('groups elements contiguously at the topmost member and ungroups in place', () => {
    const { ids, store } = setup()
    const group = store.elementGroup.create([ids[0], ids[2]])
    expect(group?.elementIds).toEqual([ids[0], ids[2]])
    expect(order(store)).toEqual(['e1', 'e0', 'e2', 'e3', 'e4'])

    store.elementGroup.ungroup(group?.id ?? '')
    expect(store.elementGroup.list).toEqual([])
    expect(order(store)).toEqual(['e1', 'e0', 'e2', 'e3', 'e4'])
  })

  it('nests groups and keeps membership when undoing', () => {
    const { ids, store } = setup()
    const inner = store.elementGroup.create([ids[0], ids[1]])
    const outer = store.elementGroup.create([ids[0], ids[2]])
    expect(outer?.elementIds).toHaveLength(3)
    expect(
      store.elementGroup.list.find((g) => g.id === inner?.id)?.parentId,
    ).toBe(outer?.id)
    expect(store.elementGroup.findByElement(ids[0])?.id).toBe(inner?.id)

    store.history.undo()
    expect(store.elementGroup.list).toHaveLength(1)
    store.history.redo()
    expect(store.elementGroup.list).toHaveLength(2)
  })

  it('clears collapsed groups when restoring history or replacing the document', () => {
    const { ids, store } = setup()
    const group = store.elementGroup.create([ids[0], ids[1]])
    if (!group) {
      throw new Error('Missing group')
    }

    store.elementGroup.setCollapsed(group.id, true)
    store.history.undo()
    expect(store.elementGroup.isCollapsed(group.id)).toBe(false)

    store.history.redo()
    store.elementGroup.setCollapsed(group.id, true)
    store.document.create()
    expect(store.elementGroup.isCollapsed(group.id)).toBe(false)
  })

  it('reorders groups as a unit and keeps members contiguous', () => {
    const { ids, store } = setup()
    const group = store.elementGroup.create([ids[0], ids[1]])
    store.selection.set([ids[0], ids[1]])
    store.element.sendTo('front')
    expect(order(store).slice(-2)).toEqual(['e0', 'e1'])

    store.selection.set([ids[4]])
    store.element.sendTo('front')
    store.element.reorder(-1)
    expect(order(store)).toEqual(['e2', 'e3', 'e4', 'e0', 'e1'])
    expect(group?.elementIds).toBeDefined()
    expect(store.elementGroup.list[0].elementIds).toEqual([ids[0], ids[1]])
  })

  it('moves an element into and out of a group by drop position', () => {
    const { ids, store } = setup()
    const group = store.elementGroup.create([ids[0], ids[1]])
    store.element.moveLayerNodes(
      store.scope.active.id,
      [{ id: ids[4], kind: 'element' }],
      { id: group?.id ?? '', kind: 'group' },
      'inside',
    )
    expect(store.elementGroup.list[0].elementIds).toContain(ids[4])

    store.element.moveLayerNodes(
      store.scope.active.id,
      [{ id: ids[4], kind: 'element' }],
      { id: ids[3], kind: 'element' },
      'above',
    )
    expect(store.elementGroup.list[0].elementIds).not.toContain(ids[4])
  })

  it('locks the explicit group and independent layer in one undo step', () => {
    const { ids, store } = setup()
    const group = store.elementGroup.create([ids[0], ids[1]])
    if (!group) {
      throw new Error('Missing group')
    }
    store.element.setFlag([ids[1]], 'locked', true)
    store.selection.setTargets([
      layerGroupKey('elementGroup', group.id),
      ids[4],
    ])
    store.elementGroup.toggleSelectionLock()
    expect(store.elementGroup.isLocked(group.id)).toBe(true)
    expect(store.element.get(ids[0])?.locked).toBe(false)
    expect(store.element.get(ids[4])?.locked).toBe(true)
    store.history.undo()
    expect(store.elementGroup.isLocked(group.id)).toBe(false)
    expect(store.element.get(ids[1])?.locked).toBe(true)
    expect(store.element.get(ids[4])?.locked).toBe(false)
  })

  it('retains group selection when deleting another layer or one member', () => {
    const { ids, store } = setup()
    const group = store.elementGroup.create([ids[0], ids[1], ids[2]])
    if (!group) {
      throw new Error('Missing group')
    }
    const key = layerGroupKey('elementGroup', group.id)
    store.element.removeIds([ids[4], ids[0]])
    expect(store.selection.targetIds).toEqual([key])
    expect(store.selection.ids).toEqual([ids[1], ids[2]])
    store.element.removeIds([ids[1], ids[2]])
    expect(store.selection.targetIds).toEqual([])
  })

  it('preserves child visibility and lock and prunes on delete', () => {
    const { ids, store } = setup()
    const group = store.elementGroup.create([ids[0], ids[1]])
    store.element.setFlag([ids[1]], 'visible', false)
    store.element.setFlag([ids[1]], 'locked', true)
    store.elementGroup.toggleFlag(group?.id ?? '', 'visible')
    expect(store.element.get(ids[0])?.visible).toBe(true)
    expect(
      store.canvas
        .getPage(store.scope.active.id)
        ?.elements.find((node) => node.id === ids[0])?.visible,
    ).toBe(false)
    expect(store.elementGroup.isVisible(group?.id ?? '')).toBe(false)
    expect(
      store.element
        .getByPage(store.scope.active.id, { visible: true })
        .map((node) => node.id),
    ).not.toContain(ids[0])
    store.elementGroup.toggleFlag(group?.id ?? '', 'visible')
    store.elementGroup.toggleFlag(group?.id ?? '', 'locked')
    expect(store.element.get(ids[0])?.locked).toBe(false)
    expect(
      store.canvas
        .getPage(store.scope.active.id)
        ?.elements.find((node) => node.id === ids[0])?.locked,
    ).toBe(true)
    store.elementGroup.toggleFlag(group?.id ?? '', 'locked')
    expect(store.element.get(ids[1])).toMatchObject({
      locked: true,
      visible: false,
    })

    store.element.removeIds([ids[0]])
    expect(store.elementGroup.list[0].elementIds).toEqual([ids[1]])
    store.element.removeIds([ids[1]])
    expect(store.elementGroup.list).toEqual([])
  })

  it('duplicates groups with the copied members', () => {
    const { ids, store } = setup()
    store.elementGroup.create([ids[0], ids[1]])
    store.element.duplicate([ids[0], ids[1]])
    expect(store.elementGroup.list).toHaveLength(2)
  })

  it('drops invalid persisted groups on load', () => {
    const { ids, store } = setup()
    const group = store.elementGroup.create([ids[0], ids[2]])
    const json = JSON.parse(JSON.stringify(store.document.data))
    const { document } = deserializeDocument(json)
    expect(document.elementGroups).toHaveLength(1)

    json.elementGroups = [
      { ...group, elementIds: [ids[0], ids[3]] },
      { elementIds: [], id: 'empty', name: 'x', pageId: group?.pageId },
    ]
    expect(deserializeDocument(json).document.elementGroups).toEqual([])
  })

  it('selects a group independently and aligns each object without changing internal offsets', () => {
    const { ids, store } = setup()
    store.element.update(ids[0], { x: 20, y: 30 })
    store.element.update(ids[1], { x: 45, y: 60 })
    const group = store.elementGroup.create(ids.slice(0, 2))
    if (!group) {
      throw new Error('Missing group')
    }
    const key = layerGroupKey('elementGroup', group.id)
    expect(store.selection.targetIds).toEqual([key])
    expect(store.selection.ids).toEqual(ids.slice(0, 2))
    store.element.align('left', { target: 'page' })
    expect(store.element.get(ids[0])).toMatchObject({ x: 0, y: 30 })
    expect(store.element.get(ids[1])).toMatchObject({ x: 25, y: 60 })

    store.selection.setTargets([key, ids[0], ids[2]])
    store.selection.setKeyId(key)
    store.element.align('top', { keyId: key, target: 'key' })
    expect(store.selection.units.map((unit) => unit.id)).toEqual([key, ids[2]])
    expect(store.element.get(ids[2])?.y).toBe(30)
    expect(store.element.get(ids[1])?.y).toBe(60)
    store.element.setFlag([ids[1]], 'locked', true)
    store.element.align('right', { target: 'page' })
    expect(store.element.get(ids[0])?.x).toBe(0)

    store.selection.set(ids.slice(0, 2))
    expect(store.selection.groups).toEqual([])
    expect(store.selection.units).toHaveLength(2)
  })

  it('uses one row for a noncontiguous repeat group and reorders it only on command', () => {
    const { ids, page, store } = setup()
    const repeat = store.repeatGroup.create(page.id, [ids[0], ids[2]], {
      collection: 'items',
    })
    if (!repeat) {
      throw new Error('Missing repeat group')
    }
    const key = layerGroupKey('repeatGroup', repeat.id)
    expect(store.selection.targetIds).toEqual([key])
    const rows = store.elementGroup.getRows(page.id)
    expect(
      rows.filter((row) => row.kind === 'group' && row.group.id === key),
    ).toHaveLength(1)
    expect(order(store)).toEqual(['e0', 'e1', 'e2', 'e3', 'e4'])
    store.element.sendTo('front')
    expect(order(store)).toEqual(['e1', 'e3', 'e4', 'e0', 'e2'])
    expect(store.repeatGroup.find(repeat.id)?.elementIds).toEqual([
      ids[0],
      ids[2],
    ])
    store.history.undo()
    expect(order(store)).toEqual(['e0', 'e1', 'e2', 'e3', 'e4'])
  })

  it('keeps overlapping legacy memberships without reordering on load', () => {
    const { ids, page, store } = setup()
    const repeat = store.repeatGroup.create(page.id, [ids[1], ids[2]], {
      collection: 'items',
    })
    if (!repeat) {
      throw new Error('Missing repeat group')
    }
    expect(store.elementGroup.create(ids.slice(0, 2))).toBeNull()
    const ordinary = {
      elementIds: ids.slice(0, 2),
      id: 'legacy',
      name: 'Legacy',
      pageId: page.id,
    }
    store.document.data.elementGroups = [ordinary]
    const doc = deserializeDocument(
      JSON.parse(JSON.stringify(store.document.data)),
    ).document
    expect(doc.elementGroups?.[0].elementIds).toEqual(ids.slice(0, 2))
    expect(doc.repeatGroups?.[0].elementIds).toEqual([ids[1], ids[2]])
    expect(
      store.elementGroup.layerTree
        .filter((row) => row.kind === 'group')
        .map((row) => row.group.id),
    ).toEqual([
      layerGroupKey('elementGroup', ordinary.id),
      layerGroupKey('repeatGroup', repeat.id),
    ])
    expect(order(store)).toEqual(['e0', 'e1', 'e2', 'e3', 'e4'])
  })

  it('omits follow blocks that cannot accept the selected layer without crossing a group', () => {
    const { ids, page, store } = setup()
    store.elementGroup.create([ids[0], ids[1]])
    const block = store.followBlock.create(page.id, [ids[2]], {
      id: ids[3],
      kind: 'element',
    })
    if (!block) {
      throw new Error('Missing follow block')
    }
    expect(store.followBlock.getJoinable([ids[0]])).toEqual([])
    expect(store.followBlock.addMembers(block.id, [ids[0]])).toBe(false)
    expect(store.followBlock.getJoinable([ids[0], ids[1]])).toEqual([block])
  })

  it('maintains follow gap for whole-group alignment and retains the target when duplicating', () => {
    const { ids, page, store } = setup()
    store.element.update(ids[0], { height: 10, x: 20, y: 20 })
    store.element.update(ids[1], { height: 10, x: 25, y: 40 })
    store.element.update(ids[2], { height: 10, x: 45, y: 50 })
    const group = store.followBlock.create(
      page.id,
      ids.slice(1, 3),
      { id: ids[0], kind: 'element' },
      10,
    )
    if (!group) {
      throw new Error('Missing follow block')
    }
    store.layout.register('test-follow', (doc, movedIds, reshapedIds) => {
      store.followBlock.syncGaps(movedIds, reshapedIds)
      return computeFollowLayout(doc)
    })
    const key = layerGroupKey('followBlock', group.id)
    store.selection.setTargets([key])
    store.element.align('top', { target: 'page' })
    expect(store.followBlock.find(group.id)?.gap).toBe(-30)
    expect(store.element.get(ids[2])?.y).toBe(10)
    store.elementGroup.duplicate(key)
    expect(store.followBlock.list).toHaveLength(2)
    expect(store.selection.groups[0].sourceId).not.toBe(group.id)
    expect(
      store.followBlock.find(store.selection.groups[0].sourceId)?.target,
    ).toEqual(group.target)
  })

  it('pastes a copied layout group as a group and remaps selected members', () => {
    const { ids, page, store } = setup()
    const repeat = store.repeatGroup.create(page.id, [ids[0], ids[2]], {
      collection: 'items',
    })
    if (!repeat) {
      throw new Error('Missing repeat group')
    }
    const key = layerGroupKey('repeatGroup', repeat.id)
    store.elementGroup.setColor(key, '#123456')
    store.clipboard.copy()
    store.clipboard.paste('in-place')
    const [copy] = store.selection.groups
    expect(copy).toMatchObject({ color: '#123456', kind: 'repeatGroup' })
    expect(copy.sourceId).not.toBe(repeat.id)
    expect(copy.elementIds).toHaveLength(2)
    expect(copy.elementIds.every((id) => !ids.includes(id))).toBe(true)
    expect(store.repeatGroup.find(copy.sourceId)?.collection).toBe('items')
  })

  it('replaces an isolated group with an element and leaves visibility and history unchanged', () => {
    const { ids, store } = setup()
    const group = store.elementGroup.create(ids.slice(0, 2))
    if (!group) {
      throw new Error('Missing group')
    }
    const [member, , outside] = ids
    const key = layerGroupKey('elementGroup', group.id)
    store.elementGroup.toggleFlag(key, 'visible')
    store.element.toggleFlag(outside, 'locked')
    const saved = JSON.stringify(store.document.data)
    store.history.reset()

    store.elementGroup.toggleIsolation(key)
    expect(store.elementGroup.isolated?.id).toBe(key)
    store.elementGroup.toggleIsolation(member)
    expect(store.elementGroup.isolatedIds).toEqual(new Set([member]))
    expect(store.selection.targetIds).toEqual([member])
    store.elementGroup.toggleIsolation('missing-target')
    expect(store.elementGroup.isolated?.id).toBe(member)
    store.elementGroup.toggleIsolation(outside)
    expect(store.elementGroup.isolatedIds).toEqual(new Set([outside]))
    store.elementGroup.toggleIsolation(outside)
    expect(store.elementGroup.isolatedIds).toBeNull()
    expect(JSON.stringify(store.document.data)).toBe(saved)
    expect(store.history.canUndo).toBe(false)

    store.elementGroup.toggleIsolation(member)
    store.element.removeIds([member])
    expect(store.elementGroup.isolated).toBeUndefined()
  })

  it('keeps isolation out of output and persists group color and visibility', () => {
    const { ids, store } = setup()
    const inner = store.elementGroup.create(ids.slice(0, 2))
    const outer = store.elementGroup.create(ids.slice(0, 3))
    if (!inner || !outer) {
      throw new Error('Missing groups')
    }
    const key = layerGroupKey('elementGroup', outer.id)
    store.elementGroup.toggleCollapsed(key, true)
    expect(store.elementGroup.isCollapsed(inner.id)).toBe(true)
    store.elementGroup.toggleCollapsed(key, true)
    expect(store.elementGroup.isCollapsed(inner.id)).toBe(false)
    store.elementGroup.setColor(key, '#123456')
    const saved = JSON.stringify(store.document.data)
    store.elementGroup.toggleIsolation(key)
    expect([...(store.elementGroup.isolatedIds ?? [])]).toEqual(ids.slice(0, 3))
    expect(JSON.stringify(store.document.data)).toBe(saved)
    store.elementGroup.toggleFlag(key, 'visible')
    const restored = deserializeDocument(
      JSON.parse(JSON.stringify(store.document.data)),
    ).document
    expect(
      restored.elementGroups?.find((group) => group.id === outer.id),
    ).toMatchObject({ color: '#123456', visible: false })
    const output = applyGroupVisibility(restored)
    expect(output.pages[0].elements.map((node) => node.visible)).toEqual([
      false,
      false,
      false,
      true,
      true,
    ])
    expect(restored.pages[0].elements.every((node) => node.visible)).toBe(true)
  })
})
