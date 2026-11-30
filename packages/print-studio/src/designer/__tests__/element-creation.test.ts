// @vitest-environment jsdom
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { Point } from '../../core/geometry'

import { createElement } from '../../core/document-model'
import {
  cloneElementDefinition,
  elementRegistry,
} from '../../core/element-registry'
import { getElementMinSize } from '../../core/element-transform'
import { PX_PER_MM, round } from '../../core/units'
import { registerBuiltinElements } from '../../elements'
import { getEditorContext } from '../context/editor-context'
import { bindElementRegistryEvents } from '../events/store-event-bindings'
import { beginCreateDrag } from '../interactions/create'
import { registerStageElements } from '../services/stage-service'
import { useEditorStore } from '../stores/editor-store'

let pinia: ReturnType<typeof createPinia>
let unbindElements: () => void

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
  const ctx = getEditorContext()
  unbindElements = bindElementRegistryEvents(ctx.elements, ctx.events)
  useEditorStore().document.create()
  registerStageElements(null, document.createElement('div'))
})

afterEach(() => {
  vi.unstubAllGlobals()
  unbindElements()
  registerStageElements(null, null)
  disposePinia(pinia)
})

function simulateElementCreation(
  type: string,
  x: number,
  y: number,
  dragDistance: number | Point = 0,
  options: { beforeRelease?: () => void; cancel?: boolean } = {},
): void {
  const store = useEditorStore()
  const page = getPage()
  const layout = store.view.getLayout(page.id)
  if (!layout) {
    throw new Error('Missing page layout')
  }
  const event = {
    clientX: (layout.x + x) * PX_PER_MM * store.view.zoom,
    clientY: (layout.y + y) * PX_PER_MM * store.view.zoom,
    currentTarget: document.createElement('div'),
    pointerId: 1,
  } as unknown as PointerEvent
  beginCreateDrag(store, event, type, page, getEditorContext())

  const delta =
    typeof dragDistance === 'number'
      ? { x: dragDistance, y: dragDistance }
      : dragDistance
  if (delta.x !== 0 || delta.y !== 0) {
    const move = new MouseEvent('pointermove', {
      clientX: event.clientX + delta.x,
      clientY: event.clientY + delta.y,
    })
    Object.defineProperty(move, 'pointerId', { value: 1 })
    window.dispatchEvent(move)
  }

  options.beforeRelease?.()
  const release = new MouseEvent(options.cancel ? 'pointercancel' : 'pointerup')
  Object.defineProperty(release, 'pointerId', { value: 1 })
  window.dispatchEvent(release)
}

function getPage() {
  const page = useEditorStore().page.active
  if (!page) {
    throw new Error('Missing active page')
  }
  return page
}

describe('click element creation', () => {
  it.each(['rect', 'line'])(
    'cancels a %s drag if its tool is disabled and re-enabled before release',
    (type) => {
      const store = useEditorStore()
      store.history.reset()
      const original = elementRegistry.get(type)
      if (!original) {
        throw new Error('Missing element definition')
      }
      const definition = cloneElementDefinition(original, {
        toolEnabled: false,
      })
      const releaseDefinition = elementRegistry.registerScoped(definition, true)
      const releaseTool = elementRegistry.enableTool(type)
      let releaseAgain: (() => void) | undefined
      try {
        simulateElementCreation(type, 100, 100, 40, {
          beforeRelease() {
            releaseTool()
            releaseAgain = elementRegistry.enableTool(type)
          },
        })
        expect(getPage().elements).toHaveLength(0)
        expect(store.element.draftElement).toBeNull()
        expect(store.history.canUndo).toBe(false)
      } finally {
        releaseAgain?.()
        releaseTool()
        releaseDefinition()
      }
    },
  )

  it.each(['rect', 'line', 'table', 'qrcode'])(
    'ignores clicks and small pointer movements for %s by default',
    (type) => {
      const store = useEditorStore()
      store.history.reset()
      simulateElementCreation(type, 100, 100)
      simulateElementCreation(type, 100, 100, 1)

      expect(getPage().elements).toHaveLength(0)
      expect(store.element.draftElement).toBeNull()
      expect(store.history.canUndo).toBe(false)
    },
  )

  it.each(['rect', 'line'])(
    'supports repeated clicks for %s only while enabled',
    (type) => {
      const store = useEditorStore()
      store.view.setTool(`element:${type}`)
      store.view.updateSettings({ clickToCreate: true })
      simulateElementCreation(type, 50, 50)
      simulateElementCreation(type, 100, 100)
      simulateElementCreation(type, 120, 120, 40)

      expect(getPage().elements).toHaveLength(3)
      expect(store.view.activeTool).toBe(`element:${type}`)
      expect(store.selection.ids).toEqual([getPage().elements[2].id])

      store.view.updateSettings({ clickToCreate: false })
      simulateElementCreation(type, 150, 150)

      expect(getPage().elements).toHaveLength(3)
      expect(store.view.activeTool).toBe(`element:${type}`)
    },
  )

  it.each(['rect', 'line'])(
    'draws %s by dragging with click placement disabled',
    (type) => {
      const store = useEditorStore()
      store.view.setTool(`element:${type}`)
      store.history.reset()
      simulateElementCreation(type, 50, 50, 40)

      expect(getPage().elements).toHaveLength(1)
      expect(getPage().elements[0].width).toBeCloseTo(40 / PX_PER_MM, 1)
      expect(store.view.activeTool).toBe('select')
      expect(store.selection.ids).toEqual([getPage().elements[0].id])
      expect(store.element.draftElement).toBeNull()
      store.history.undo()
      expect(getPage().elements).toHaveLength(0)
    },
  )

  it.each(['table', 'rect', 'qrcode'])(
    'uses the resolved %s dimensions and centers its selection bounds',
    (type) => {
      const store = useEditorStore()
      store.view.updateSettings({ clickToCreate: true })
      const expected = createElement(type)
      simulateElementCreation(type, 100, 100)
      const node = getPage().elements[0]

      expect(node).toMatchObject({
        height: expected.height,
        width: expected.width,
        x: round(100 - expected.width / 2),
        y: round(100 - expected.height / 2),
      })
      expect(store.selection.ids).toEqual([node.id])
      expect(store.element.draftElement).toBeNull()
      store.history.undo()
      expect(getPage().elements).toHaveLength(0)
    },
  )

  it('clamps a table to page edges using its measured height', () => {
    useEditorStore().view.updateSettings({ clickToCreate: true })
    const page = getPage()
    const expected = createElement('table')
    simulateElementCreation('table', page.width, page.height)

    expect(page.elements[0]).toMatchObject({
      height: expected.height,
      x: round(page.width - expected.width),
      y: round(page.height - expected.height),
    })
  })
})

describe('drag creation size constraints', () => {
  beforeEach(() => {
    const store = useEditorStore()
    store.view.updateSettings({
      snapToElements: false,
      snapToGrid: false,
      snapToGuides: false,
      snapToMargins: false,
    })
    store.history.reset()
  })

  it.each([
    { x: 40, y: 15 },
    { x: -40, y: 15 },
    { x: 40, y: -15 },
    { x: -40, y: -15 },
  ])(
    'keeps a small table draft free and anchors its final bounds for %o',
    (delta) => {
      const store = useEditorStore()
      const minimum = getElementMinSize(createElement('table'))
      const width = round(Math.abs(delta.x) / PX_PER_MM)
      const height = round(minimum.height)

      simulateElementCreation('table', 100, 100, delta, {
        beforeRelease() {
          expect(store.element.draftElement).toMatchObject({
            height: round(Math.abs(delta.y) / PX_PER_MM),
            width,
          })
          expect(getPage().elements).toHaveLength(0)
          expect(store.history.canUndo).toBe(false)
        },
      })

      const node = getPage().elements[0]
      expect(node).toMatchObject({
        height,
        width,
        x: delta.x < 0 ? round(100 - width) : 100,
        y: delta.y < 0 ? round(100 - height) : 100,
      })
      expect(store.selection.ids).toEqual([node.id])
      expect(store.element.draftElement).toBeNull()
      expect(store.element.draftPageId).toBe('')
      store.history.undo()
      expect(getPage().elements).toHaveLength(0)
      expect(store.history.canUndo).toBe(false)
      store.history.redo()
      expect(getPage().elements[0]).toEqual(node)
    },
  )

  it('preserves a table drawn taller than its natural height', () => {
    simulateElementCreation('table', 100, 100, { x: 120, y: -180 })

    expect(getPage().elements[0]).toMatchObject({
      height: round(180 / PX_PER_MM),
      width: round(120 / PX_PER_MM),
      x: 100,
      y: round(100 - 180 / PX_PER_MM),
    })
  })

  it('anchors a near-horizontal upward draw to the pointer starting position', () => {
    simulateElementCreation('table', 100, 100, { x: 40, y: -0.5 })

    const node = getPage().elements[0]
    expect(node.y + node.height).toBeCloseTo(100, 2)
    expect(node.height).toBeCloseTo(
      getElementMinSize(createElement('table')).height,
      2,
    )
  })

  it('discards a cancelled undersized table without recording history', () => {
    const store = useEditorStore()
    store.view.setTool('element:table')
    simulateElementCreation('table', 100, 100, 15, { cancel: true })

    expect(getPage().elements).toHaveLength(0)
    expect(store.element.draftElement).toBeNull()
    expect(store.element.draftPageId).toBe('')
    expect(store.view.activeTool).toBe('element:table')
    expect(store.history.canUndo).toBe(false)
  })

  it.each(['rect', 'line'])(
    'discards a %s draft if its creation tool is disabled mid-drag',
    (type) => {
      const store = useEditorStore()
      const original = elementRegistry.get(type)
      if (!original) {
        throw new Error('Missing element definition')
      }
      const definition = cloneElementDefinition(original, {
        toolEnabled: false,
      })
      const releaseDefinition = elementRegistry.registerScoped(definition, true)
      const releaseTool = elementRegistry.enableTool(type)
      try {
        simulateElementCreation(type, 100, 100, 40, {
          beforeRelease() {
            expect(store.element.draftElement).not.toBeNull()
            releaseTool()
          },
        })
        expect(getPage().elements).toHaveLength(0)
        expect(store.element.draftElement).toBeNull()
        expect(store.history.canUndo).toBe(false)
      } finally {
        releaseTool()
        releaseDefinition()
      }
    },
  )

  it.each([
    { height: 1, pointCount: undefined, type: 'rect' },
    { height: round(40 / PX_PER_MM), pointCount: undefined, type: 'qrcode' },
    { height: 0, pointCount: 2, type: 'line' },
  ])(
    'preserves the existing $type geometry when committing',
    ({ height, pointCount, type }) => {
      const store = useEditorStore()
      simulateElementCreation(
        type,
        100,
        100,
        { x: 40, y: 0 },
        {
          beforeRelease() {
            expect(store.element.draftElement).not.toBeNull()
          },
        },
      )

      const node = getPage().elements[0]
      expect(node.width).toBeCloseTo(40 / PX_PER_MM, 2)
      expect(node.x).toBe(100)
      expect(node.y).toBe(100)
      expect(node.height).toBe(height)
      expect(node.points?.length).toBe(pointCount)
    },
  )

  it('enforces the same minimum when a draft is committed directly', () => {
    const store = useEditorStore()
    const draft = createElement('table', { x: 10, y: 20 })
    const minimum = getElementMinSize(draft)
    draft.height = 1
    store.element.setDraft(draft, getPage().id)
    const node = store.element.commitDraft()

    expect(node).toMatchObject({
      height: round(minimum.height),
      x: 10,
      y: 20,
    })
  })
})
