// @vitest-environment jsdom
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { ElementNode, FollowBlock, PrintDocument } from '@/core/types'

import { computeFollowLayout, getLayoutBounds } from '@/core/follow-layout'
import { translateNodePatch } from '@/core/geometry'
import { registerBuiltinElements } from '@/elements'

import { getEditorContext } from '../context/editor-context'
import { bindStoreEvents } from '../events/store-event-bindings'
import { createGeometryUpdater } from '../interactions/geometry-update'
import { beginMoveDrag } from '../interactions/move'
import { followLayoutPlugin } from '../plugins/follow-layout'
import { registerStageElements } from '../services/stage-service'

const ctx = getEditorContext()
let pinia: ReturnType<typeof createPinia>
let disposeLayout: (() => void) | void
const disposers: (() => void)[] = []

beforeEach(() => {
  localStorage.clear()
  pinia = createPinia()
  setActivePinia(pinia)
  registerBuiltinElements()
  ctx.store().document.create()
  disposeLayout = followLayoutPlugin.setup(ctx)
})

afterEach(() => {
  for (const dispose of disposers.splice(0).reverse()) {
    dispose()
  }
  disposeLayout?.()
  registerStageElements(null, null)
  vi.restoreAllMocks()
  disposePinia(pinia)
})

function required<Value>(value: null | undefined | Value): Value {
  if (value === undefined || value === null) {
    throw new Error('Missing test fixture')
  }
  return value
}

function createFixture() {
  const store = ctx.store()
  const source = required(
    store.element.add('rect', { height: 10, width: 20, x: 10, y: 10 }),
  )
  const footer = required(
    store.element.add('text', { height: 5, width: 20, x: 10, y: 80 }),
  )
  const block = required(
    store.followBlock.create(
      store.page.activeId,
      [footer.id],
      { id: source.id, kind: 'element' },
      3,
    ),
  )
  return { block, footer, source, store }
}

function expectGap(block: FollowBlock, targets: ElementNode[]): void {
  const store = ctx.store()
  const targetBounds = required(getLayoutBounds(targets))
  const bounds = required(
    getLayoutBounds(store.element.getMany(block.elementIds)),
  )
  expect(bounds.y - targetBounds.y - targetBounds.height).toBeCloseTo(
    block.gap,
    2,
  )
}

describe('canvas follow layout', () => {
  it('positions on creation and restores geometry with the relationship in one undo', () => {
    const { block, footer, source, store } = createFixture()
    expectGap(block, [source])
    store.history.undo()
    expect(store.element.get(footer.id)?.y).toBe(80)
    expect(store.followBlock.list).toEqual([])
    store.history.redo()
    expectGap(block, [required(store.element.get(source.id))])
  })

  it('follows every transient update and commits target and follower together', () => {
    const { block, footer, source, store } = createFixture()
    store.element.update(source.id, { y: 20 }, { transient: true })
    expectGap(block, [source])
    store.element.update(source.id, { height: 25 }, { transient: true })
    expectGap(block, [source])
    expect(footer.y).toBe(48)
    store.history.commit()
    store.history.undo()
    expect(store.element.get(source.id)?.y).toBe(10)
    expect(store.element.get(footer.id)?.y).toBe(23)
    store.history.redo()
    expect(store.element.get(footer.id)?.y).toBe(48)
  })

  it('ignores vertical movement of a single-member block without adding history or invalidating redo', () => {
    const { footer, store } = createFixture()
    store.history.reset()
    store.element.update(footer.id, { y: 100 })
    expect(footer.y).toBe(23)
    expect(store.history.canUndo).toBe(false)
    store.element.update(footer.id, { x: 30 })
    store.history.undo()
    store.element.update(footer.id, { y: -30 })
    expect(store.history.canRedo).toBe(true)
    store.history.redo()
    expect(store.element.get(footer.id)?.x).toBe(30)
  })

  it('keeps gap during keyboard moves, align and distribute actions', () => {
    const { block, footer, source, store } = createFixture()
    store.selection.set([footer.id])
    store.element.nudge(4, 20)
    expect(footer.x).toBe(14)
    expectGap(block, [source])
    store.element.align('bottom')
    expectGap(block, [source])
    const other = required(store.element.add('rect', { y: 100 }))
    store.selection.set([source.id, footer.id, other.id])
    store.element.distribute('v')
    expectGap(block, [source])
  })

  it('propagates through reversed chains and keeps independent followers independent', () => {
    const { block, footer, source, store } = createFixture()
    const signature = required(store.element.add('text', { height: 6 }))
    const chain = required(
      store.followBlock.create(
        store.page.activeId,
        [signature.id],
        { id: block.id, kind: 'followBlock' },
        4,
      ),
    )
    const sibling = required(store.element.add('text'))
    const siblingBlock = required(
      store.followBlock.create(
        store.page.activeId,
        [sibling.id],
        { id: source.id, kind: 'element' },
        3,
      ),
    )
    const document: PrintDocument = JSON.parse(
      JSON.stringify(store.document.data),
    )
    required(document.followBlocks).reverse()
    const original = JSON.stringify(document)
    const patches = computeFollowLayout({
      ...document,
      pages: document.pages.map((page) => {
        return {
          ...page,
          elements: page.elements.map((node) => {
            return node.id === source.id ? { ...node, y: 25 } : node
          }),
        }
      }),
    })
    expect(JSON.stringify(document)).toBe(original)
    expect(patches.map((entry) => entry.id).sort()).toEqual(
      [footer.id, signature.id, sibling.id].sort(),
    )
    store.element.update(source.id, { y: 25 })
    expectGap(block, [source])
    expectGap(chain, [footer])
    expectGap(siblingBlock, [source])
    expect(sibling.y).toBe(footer.y)
  })

  it('moves a target and its followers once regardless of batch order', () => {
    const { block, footer, source, store } = createFixture()
    for (const ids of [
      [source.id, footer.id],
      [footer.id, source.id],
    ]) {
      const nodes = store.element.getMany(ids)
      const originalY = source.y
      store.element.updateMany(
        nodes.map((node) => {
          return { id: node.id, patch: translateNodePatch(node, 4, 10) }
        }),
        { transient: true },
      )
      expect(source.y).toBe(originalY + 10)
      expectGap(block, [source])
    }
  })

  it('updates through pointer move frames before release and commits a drag only once', () => {
    const { block, footer, source, store } = createFixture()
    const content = document.createElement('div')
    registerStageElements(content, content)
    const commit = vi.spyOn(store.history, 'commit')
    store.view.setZoom(1)
    store.view.settings.snapToElements = false
    store.view.settings.snapToGuides = false
    store.view.settings.snapToMargins = false
    const pointerDown = new MouseEvent('pointerdown', {
      clientX: 100,
      clientY: 100,
    })
    Object.defineProperties(pointerDown, {
      currentTarget: { value: content },
      pointerId: { value: 1 },
    })
    beginMoveDrag(
      store,
      pointerDown as PointerEvent,
      source.id,
      store.page.active,
    )
    for (const clientY of [120, 140, 160]) {
      const pointerMove = new MouseEvent('pointermove', {
        clientX: 100,
        clientY,
      })
      Object.defineProperty(pointerMove, 'pointerId', { value: 1 })
      window.dispatchEvent(pointerMove)
      expectGap(block, [source])
      expect(footer.y).toBeGreaterThan(23)
      expect(commit).not.toHaveBeenCalled()
    }
    const pointerUp = new MouseEvent('pointerup')
    Object.defineProperty(pointerUp, 'pointerId', { value: 1 })
    window.dispatchEvent(pointerUp)
    expect(commit).toHaveBeenCalledTimes(1)
    store.history.undo()
    expect(store.element.get(source.id)?.y).toBe(10)
    expect(store.element.get(footer.id)?.y).toBe(23)
  })

  it('preserves internal editing without accumulating corrections over drag frames', () => {
    const { block, footer, source, store } = createFixture()
    store.followBlock.remove(block.id)
    const second = required(
      store.element.add('rect', { height: 5, x: 30, y: footer.y + 10 }),
    )
    const multi = required(
      store.followBlock.create(
        store.page.activeId,
        [footer.id, second.id],
        { id: source.id, kind: 'element' },
        3,
      ),
    )
    const initialY = footer.y
    const initialSecondY = second.y
    const updateGeometry = createGeometryUpdater(store, store.page.active)
    for (const offset of [-2, -4, -4, -2, 0]) {
      updateGeometry([{ id: footer.id, patch: { y: initialY + offset } }])
      expectGap(multi, [source])
      expect(second.y).toBe(initialSecondY - offset)
    }
    expect(second.y).toBe(initialSecondY)
    store.history.reset()
    updateGeometry([
      { id: footer.id, patch: { y: initialY + 5 } },
      { id: second.id, patch: { y: initialSecondY + 5 } },
    ])
    store.history.commit()
    expect(footer.y).toBe(initialY)
    expect(second.y).toBe(initialSecondY)
    expect(store.history.canUndo).toBe(false)
  })

  it('preserves point geometry and follows rotated bounds even for locked members', () => {
    const { block, footer, source, store } = createFixture()
    store.followBlock.remove(block.id)
    const line = required(
      store.element.add('line', {
        height: 5,
        points: [
          { x: 10, y: 70 },
          { x: 30, y: 75 },
        ],
        width: 20,
        x: 10,
        y: 70,
      }),
    )
    const lineBlock = required(
      store.followBlock.create(
        store.page.activeId,
        [line.id],
        { id: source.id, kind: 'element' },
        2,
      ),
    )
    store.element.toggleFlag(line.id, 'locked')
    store.element.update(source.id, { rotation: 45 })
    expectGap(lineBlock, [source])
    expect(line.points?.[0].y).toBe(line.y)
    expect(required(line.points)[1].y - required(line.points)[0].y).toBe(5)
    expect(line.locked).toBe(true)
    expect(footer.y).toBe(23)
  })

  it('does not accumulate translation when rotating a follower across frames', () => {
    const { block, footer, source, store } = createFixture()
    const updateGeometry = createGeometryUpdater(store, store.page.active)
    const originalY = footer.y
    for (const rotation of [30, 60, 60, 30, 0]) {
      updateGeometry([{ id: footer.id, patch: { rotation } }])
      expectGap(block, [source])
    }
    expect(footer.y).toBe(originalY)
  })

  it('follows repeat prototype bounds without expanding sample items or pages', () => {
    const { block, footer, source, store } = createFixture()
    store.followBlock.remove(block.id)
    const group = required(
      store.repeatGroup.create(store.page.activeId, [source.id]),
    )
    const repeatedBlock = required(
      store.followBlock.create(
        store.page.activeId,
        [footer.id],
        { id: group.id, kind: 'repeatGroup' },
        2,
      ),
    )
    store.element.update(source.id, { height: 30, y: 40 })
    expectGap(repeatedBlock, [source])
    expect(store.document.data.pages).toHaveLength(1)
    expect(store.page.active.elements).toHaveLength(2)
  })

  it('remeasures content before following and commits property edits atomically', () => {
    const store = ctx.store()
    const table = required(store.element.add('table', { x: 10, y: 10 }))
    const footer = required(store.element.add('text', { y: 150 }))
    const block = required(
      store.followBlock.create(
        store.page.activeId,
        [footer.id],
        { id: table.id, kind: 'element' },
        2,
      ),
    )
    const originalHeight = table.height
    store.element.updateProps(table.id, {
      heightMode: 'auto',
      rows: Array.from({ length: 12 }, () => ['Item', '1', '2']),
    })
    expect(table.height).toBeGreaterThan(originalHeight)
    expectGap(block, [table])
    store.history.undo()
    expect(store.element.get(table.id)?.height).toBe(originalHeight)
    expectGap(block, [required(store.element.get(table.id))])
  })

  it('updates gap and target immediately and keeps the last position after detaching', () => {
    const { block, footer, source, store } = createFixture()
    const other = required(store.element.add('rect', { height: 10, y: 50 }))
    store.followBlock.update(block.id, {
      gap: 7,
      name: block.name,
      target: { id: other.id, kind: 'element' },
    })
    expectGap(block, [other])
    store.history.undo()
    expectGap(required(store.followBlock.find(block.id)), [
      required(store.element.get(source.id)),
    ])
    store.history.redo()
    store.followBlock.remove(block.id)
    expect(store.element.get(footer.id)?.y).toBe(67)
    store.element.update(footer.id, { y: 100 })
    expect(store.element.get(footer.id)?.y).toBe(100)
  })

  it('normalizes old templates before the loaded history baseline and preserves undo behavior', () => {
    const { footer, store } = createFixture()
    const document: PrintDocument = JSON.parse(
      JSON.stringify(store.document.data),
    )
    required(
      document.pages[0].elements.find((node) => node.id === footer.id),
    ).y = 99
    store.document.loadJson(JSON.stringify(document))
    expect(store.element.get(footer.id)?.y).toBe(23)
    expect(store.history.canUndo).toBe(false)
    store.element.update(footer.id, { y: 99 })
    expect(store.history.canUndo).toBe(false)
  })

  it('publishes dependent updates before the history snapshot and supports unregistering the rule', () => {
    const { footer, source, store } = createFixture()
    disposers.push(bindStoreEvents(store, ctx.events))
    const events: string[] = []
    disposers.push(
      ctx.events.on('element:updated', ({ node }) => {
        if (node?.id === footer.id) {
          events.push(`footer:${node.y}`)
        }
      }),
      ctx.events.on('history:pushed', () => {
        events.push(`history:${footer.y}`)
      }),
    )
    store.element.update(source.id, { y: 20 })
    expect(events).toEqual(['footer:33', 'history:33'])
    disposeLayout?.()
    disposeLayout = undefined
    store.element.update(source.id, { y: 30 })
    expect(footer.y).toBe(33)
    store.element.update(footer.id, { y: 80 })
    expect(footer.y).toBe(80)
  })

  it('normalizes the initial history baseline when the plugin is installed', () => {
    const { footer, store } = createFixture()
    disposeLayout?.()
    disposeLayout = undefined
    store.element.update(footer.id, { y: 80 })
    store.history.reset()
    disposeLayout = followLayoutPlugin.setup(ctx)
    expect(footer.y).toBe(23)
    expect(store.history.canUndo).toBe(false)
    store.element.update(footer.id, { x: 30 })
    store.history.undo()
    expect(store.element.get(footer.id)?.x).toBe(10)
    expect(store.element.get(footer.id)?.y).toBe(23)
  })
})
