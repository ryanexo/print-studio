// @vitest-environment jsdom
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { deserializeDocument } from '../../core/document-model'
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

  it('propagates visibility and lock to members and prunes on delete', () => {
    const { ids, store } = setup()
    const group = store.elementGroup.create([ids[0], ids[1]])
    store.elementGroup.toggleFlag(group?.id ?? '', 'visible')
    expect(store.element.get(ids[0])?.visible).toBe(false)
    expect(store.elementGroup.isVisible(group?.id ?? '')).toBe(false)
    store.elementGroup.toggleFlag(group?.id ?? '', 'visible')
    expect(store.element.get(ids[1])?.visible).toBe(true)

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
})
