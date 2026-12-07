// @vitest-environment jsdom
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

import type { ElementNode, FollowBlock, PrintDocument } from '../../core/types'

import { expandDocument } from '../../core/document-expand'
import { computeFollowLayout } from '../../core/follow-layout'
import { translateNodePatch } from '../../core/geometry'
import { getLayoutBounds } from '../../core/layout-bounds'
import { registerBuiltinElements } from '../../elements'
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
  // 拖拽移动在生产中按帧合并；测试按同步派发断言，这里让帧回调立即执行
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    callback(0)
    return 0
  })
  vi.stubGlobal('cancelAnimationFrame', () => {})
  localStorage.clear()
  pinia = createPinia()
  setActivePinia(pinia)
  registerBuiltinElements()
  ctx.store().document.create()
  disposeLayout = followLayoutPlugin.setup(ctx)
})

afterEach(() => {
  vi.unstubAllGlobals()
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

  it('updates the gap when moving a follower and restores both position and gap through history', () => {
    const { block, footer, source, store } = createFixture()
    store.history.reset()
    store.element.update(footer.id, { y: 100 })
    expect(footer.y).toBe(100)
    expect(block.gap).toBe(80)
    expectGap(block, [source])
    store.history.undo()
    expect(store.element.get(footer.id)?.y).toBe(23)
    expect(store.followBlock.find(block.id)?.gap).toBe(3)
    store.history.redo()
    expect(store.element.get(footer.id)?.y).toBe(100)
    expect(store.followBlock.find(block.id)?.gap).toBe(80)
    store.element.update(footer.id, { y: -30 })
    expect(store.element.get(footer.id)?.y).toBe(-30)
    expect(store.followBlock.find(block.id)?.gap).toBe(-50)
  })

  it('synchronizes gap during keyboard moves, align and distribute actions', () => {
    const { block, footer, source, store } = createFixture()
    store.selection.set([footer.id])
    store.element.nudge(4, 20)
    expect(footer.x).toBe(14)
    expect(footer.y).toBe(43)
    expect(block.gap).toBe(23)
    expectGap(block, [source])
    store.element.align('bottom')
    expectGap(block, [source])
    const other = required(store.element.add('rect', { y: 100 }))
    store.selection.set([source.id, footer.id, other.id])
    store.element.distribute('vcenter')
    expectGap(block, [source])
  })

  it('keeps financial signatures and a QR code beside each other after moving and expanding a table', () => {
    const store = ctx.store()
    const table = required(
      store.element.add('table', { height: 200, x: 10, y: 10 }),
    )
    const signature = required(store.element.add('text', { x: 10, y: 100 }))
    const code = required(
      store.element.add('qrcode', { height: 20, width: 20, x: 150, y: 130 }),
    )
    const target = { id: table.id, kind: 'element' as const }
    const signatureBlock = required(
      store.followBlock.create(store.page.activeId, [signature.id], target, 3),
    )
    const codeBlock = required(
      store.followBlock.create(store.page.activeId, [code.id], target, 15),
    )
    const updateGeometry = createGeometryUpdater(store, store.page.active)
    for (const offset of [8, 4, 4, 0]) {
      updateGeometry([{ id: code.id, patch: { y: signature.y + offset } }])
      expect(code.y).toBeCloseTo(signature.y + offset)
      expect(codeBlock.gap).toBeCloseTo(signatureBlock.gap + offset)
    }
    store.history.commit()
    store.element.updateProps(table.id, {
      heightMode: 'auto',
      rows: Array.from({ length: 12 }, () => ['Item', '1', '2']),
    })
    expect(code.y).toBeCloseTo(signature.y)
    expect(code.x).toBe(150)
    expectGap(signatureBlock, [table])
    expectGap(codeBlock, [table])
    const output = expandDocument(store.document.data, {}).document
    const printedSignature = required(
      output.pages[0].elements.find((node) => node.id === signature.id),
    )
    const printedCode = required(
      output.pages[0].elements.find((node) => node.id === code.id),
    )
    expect(printedCode.y).toBeCloseTo(printedSignature.y)
    expect(printedCode.x).toBe(150)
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

  it.each(['target', 'follower'])(
    'updates through pointer move frames when dragging a %s and commits only once',
    (dragged) => {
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
        dragged === 'target' ? source.id : footer.id,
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
    },
  )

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
    for (const offset of [2, 4, 4, 2, 0]) {
      updateGeometry([{ id: footer.id, patch: { y: initialY + offset } }])
      expectGap(multi, [source])
      expect(footer.y).toBe(initialY + offset)
      expect(second.y).toBe(initialSecondY)
    }
    expect(second.y).toBe(initialSecondY)
    store.history.reset()
    updateGeometry([
      { id: footer.id, patch: { y: initialY + 5 } },
      { id: second.id, patch: { y: initialSecondY + 5 } },
    ])
    store.history.commit()
    expect(footer.y).toBe(initialY + 5)
    expect(second.y).toBe(initialSecondY + 5)
    expect(multi.gap).toBe(8)
    store.history.undo()
    expect(store.element.get(footer.id)?.y).toBe(initialY)
    expect(store.element.get(second.id)?.y).toBe(initialSecondY)
    expect(store.followBlock.find(multi.id)?.gap).toBe(3)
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

  it('keeps all group members stationary while rotating and persists overlapping bounds', () => {
    const { block, footer, source, store } = createFixture()
    store.followBlock.remove(block.id)
    store.element.update(footer.id, { height: 10, width: 180 })
    const second = required(
      store.element.add('text', { height: 10, width: 180, x: 10, y: 40 }),
    )
    const group = required(
      store.followBlock.create(
        store.page.activeId,
        [footer.id, second.id],
        { id: source.id, kind: 'element' },
        3,
      ),
    )
    const downstream = required(store.element.add('text', { y: 160 }))
    const next = required(
      store.followBlock.create(
        store.page.activeId,
        [downstream.id],
        { id: group.id, kind: 'followBlock' },
        4,
      ),
    )
    const updateGeometry = createGeometryUpdater(store, store.page.active)
    const originalY = footer.y
    const secondY = second.y
    store.history.reset()
    for (const rotation of [30, 60, 90, 60, 30, 90]) {
      updateGeometry([{ id: footer.id, patch: { rotation } }])
      expect(footer.y).toBe(originalY)
      expect(second.y).toBe(secondY)
      expectGap(group, [source])
      expectGap(next, [footer, second])
    }
    expect(group.gap).toBeLessThan(0)
    store.element.update(
      footer.id,
      { x: footer.x + 5, y: footer.y },
      { transient: true },
    )
    expect(footer.y).toBe(originalY)
    expect(second.y).toBe(secondY)
    store.history.commit()
    const saved = JSON.stringify(store.document.data)
    store.history.undo()
    expect(store.element.get(footer.id)?.rotation).toBe(0)
    expect(store.element.get(second.id)?.y).toBe(secondY)
    store.history.redo()
    expect(store.element.get(footer.id)?.rotation).toBe(90)
    expect(store.element.get(second.id)?.y).toBe(secondY)
    store.document.loadJson(saved)
    expect(store.element.get(footer.id)?.y).toBe(originalY)
    expect(store.element.get(second.id)?.y).toBe(secondY)
    expect(store.followBlock.find(group.id)?.gap).toBeLessThan(0)
  })

  it('batches dirty state serialization across synchronous geometry changes', async () => {
    const { footer, store } = createFixture()
    disposers.push(bindStoreEvents(store, ctx.events))
    await nextTick()
    const stringify = vi.spyOn(JSON, 'stringify')
    const updateGeometry = createGeometryUpdater(store, store.page.active)
    for (const rotation of [10, 20, 30, 40]) {
      updateGeometry([{ id: footer.id, patch: { rotation } }])
    }
    const documentSerializations = () =>
      stringify.mock.calls.filter(([value]) => value === store.document.data)
        .length
    expect(documentSerializations()).toBe(0)
    await nextTick()
    expect(documentSerializations()).toBe(1)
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

  it('keeps dynamic table design height independent of row count and commits property edits atomically', () => {
    const store = ctx.store()
    const table = required(
      store.element.add('table', { bindings: { rows: 'items' }, x: 10, y: 10 }),
    )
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
    expect(table.height).toBe(originalHeight)
    store.element.updateProps(table.id, { minRowHeightMm: 50 })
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
    expect(store.element.get(footer.id)?.y).toBe(99)
    expect(store.history.canUndo).toBe(true)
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

describe('follow layout path independence', () => {
  it('does not shift other members when a rotated member is dragged up and down', () => {
    const store = ctx.store()
    const source = required(
      store.element.add('rect', { height: 10, width: 20, x: 10, y: 10 }),
    )
    const label = required(
      store.element.add('text', { height: 5, width: 60, x: 10, y: 30 }),
    )
    const sign = required(
      store.element.add('text', { height: 5, width: 180, x: 10, y: 60 }),
    )
    store.followBlock.create(
      store.page.activeId,
      [label.id, sign.id],
      { id: source.id, kind: 'element' },
      0,
    )
    const updateGeometry = createGeometryUpdater(store, store.page.active)
    const labelY = label.y
    updateGeometry([{ id: sign.id, patch: { rotation: 90 } }])
    expect(label.y).toBe(labelY)
    const startY = sign.y
    for (const delta of [10, 50, 200, 100, 0, -50, -100, 0, 200, 0]) {
      updateGeometry([{ id: sign.id, patch: { y: startY + delta } }])
      expect(label.y).toBe(labelY)
      expect(sign.y).toBe(startY + delta)
    }
  })
})
