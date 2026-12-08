// @vitest-environment jsdom
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

import { createErrorRuntime } from '../../components/error-fallback/core'
import { NO_TEMPLATE_ID } from '../../core/document-model'
import { PX_PER_MM } from '../../core/units'
import { registerBuiltinElements } from '../../elements'
import { getEditorContext } from '../context/editor-context'
import { beginCreateDrag } from '../interactions/create'
import { beginGuideDrag } from '../interactions/guides'
import { beginMarqueeDrag } from '../interactions/marquee'
import { beginMoveDrag } from '../interactions/move'
import { beginPointDrag } from '../interactions/point'
import { startStagePointerDrag } from '../interactions/pointer-drag'
import { beginResizeDrag, beginRotateDrag } from '../interactions/transform'
import { bindEditorErrors } from '../services/editor-resources'
import { getStageService } from '../services/stage-service'
import { useEditorStore } from '../stores/editor-store'

let pinia: ReturnType<typeof createPinia>
let store: ReturnType<typeof useEditorStore>
let target: HTMLElement
let origin: { x: number; y: number }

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
  store = useEditorStore()
  store.document.create()
  store.view.setZoom(1)
  store.view.updateSettings({
    snapToElements: false,
    snapToGrid: false,
    snapToGuides: false,
    snapToMargins: false,
  })
  target = document.createElement('div')
  origin = { x: 100, y: 50 }
  target.getBoundingClientRect = () => {
    return { left: origin.x, top: origin.y } as DOMRect
  }
  getStageService(store).registerStageElements(target, target)
})

afterEach(() => {
  vi.unstubAllGlobals()
  dispatchPointer('pointerup', 0, 0)
  getStageService(store).registerStageElements(null, null)
  disposePinia(pinia)
})

function pointerEvent(type: string, x: number, y: number, shiftKey = false) {
  const layout = requireValue(store.view.getLayout(store.scope.active.id))
  const event = new MouseEvent(type, {
    clientX: origin.x + (layout.x + x) * store.view.pxPerMm,
    clientY: origin.y + (layout.y + y) * store.view.pxPerMm,
    shiftKey,
  })
  Object.defineProperty(event, 'pointerId', { value: 1 })
  Object.defineProperty(event, 'currentTarget', { value: target })
  return event as PointerEvent
}

function dispatchPointer(type: string, x: number, y: number, shiftKey = false) {
  window.dispatchEvent(pointerEvent(type, x, y, shiftKey))
}

function requireValue<Value>(value: null | undefined | Value): Value {
  if (value === null || value === undefined) {
    throw new Error('Missing drag fixture')
  }
  return value
}

describe('marquee from outside a page', () => {
  it('adds only visible unlocked elements and clamps the rectangle to the page', () => {
    const page = store.page.active
    const baseline = requireValue(
      store.element.add('rect', { height: 2, width: 2, x: 80, y: 80 }),
    )
    const edge = requireValue(
      store.element.add('rect', { height: 2, width: 2, x: 0, y: 10 }),
    )
    store.element.add('rect', {
      height: 2,
      locked: true,
      width: 2,
      x: 0,
      y: 10,
    })
    store.element.add('rect', {
      height: 2,
      visible: false,
      width: 2,
      x: 0,
      y: 10,
    })
    store.selection.set([baseline.id])

    beginMarqueeDrag(store, pointerEvent('pointerdown', -10, 5, true))
    dispatchPointer('pointermove', 10, 20, true)
    expect(store.selection.ids).toEqual([baseline.id, edge.id])

    dispatchPointer('pointermove', page.width + 10, page.height + 10, true)
    expect(store.view.marquee?.rect).toEqual({
      height: page.height - 5,
      width: page.width,
      x: 0,
      y: 5,
    })
    expect(store.selection.ids).toEqual([baseline.id, edge.id])
    dispatchPointer('pointerup', page.width + 10, page.height + 10, true)
    expect(store.view.marquee).toBeNull()
  })

  it('waits for entry and selects edge elements using the projected press position', () => {
    const edge = requireValue(
      store.element.add('rect', { height: 2, width: 2, x: 0, y: 10 }),
    )
    beginMarqueeDrag(store, pointerEvent('pointerdown', -10, 5))
    dispatchPointer('pointermove', -5, 20)
    expect(store.view.marquee).toBeNull()
    expect(store.selection.ids).toEqual([])

    dispatchPointer('pointermove', 10, 20)
    expect(store.view.marquee?.rect).toEqual({
      height: 15,
      width: 10,
      x: 0,
      y: 5,
    })
    expect(store.selection.ids).toEqual([edge.id])
    dispatchPointer('pointercancel', 10, 20)
    expect(store.view.marquee).toBeNull()
  })

  it('preserves Shift selection when released without entering a page', () => {
    const node = requireValue(store.element.add('rect'))
    store.selection.set([node.id])
    beginMarqueeDrag(store, pointerEvent('pointerdown', -10, 5, true))
    dispatchPointer('pointermove', -5, 20)
    dispatchPointer('pointerup', -5, 20)
    expect(store.selection.ids).toEqual([node.id])
    expect(store.view.marquee).toBeNull()
  })

  it('locks the first entered page even when the pointer moves onto another page', () => {
    const first = store.page.active
    const second = store.page.add(100, 100)
    store.page.setActive(first.id)
    const layout = requireValue(store.view.getLayout(second.id))
    const firstLayout = requireValue(store.view.getLayout(first.id))
    const secondY = layout.y - firstLayout.y
    beginMarqueeDrag(store, pointerEvent('pointerdown', -10, 5))
    dispatchPointer('pointermove', 10, secondY + 20)
    expect(store.view.marquee?.pageId).toBe(second.id)
    dispatchPointer('pointermove', 10, 20)
    expect(store.view.marquee?.pageId).toBe(second.id)
    dispatchPointer('pointerup', 10, 20)
    expect(store.scope.active?.id).toBe(second.id)
    expect(store.view.marquee).toBeNull()
  })
})

describe('key object selection', () => {
  it.each([false, true])(
    'sets the clicked member as key without pointermove (Shift on release: %s)',
    (shiftOnRelease) => {
      const first = requireValue(store.element.add('rect', { x: 10, y: 15 }))
      const second = requireValue(store.element.add('rect', { x: 60, y: 15 }))
      store.selection.set([first.id, second.id])
      store.selection.setKeyId(first.id)
      const commit = vi.spyOn(store.history, 'commit')
      const onError = vi.fn()
      window.addEventListener('error', onError)

      try {
        beginMoveDrag(
          store,
          pointerEvent('pointerdown', 60, 15),
          second.id,
          store.page.active,
        )
        dispatchPointer('pointerup', 60, 15, shiftOnRelease)

        expect(onError).not.toHaveBeenCalled()
        expect(store.selection.ids).toEqual([first.id, second.id])
        expect(store.selection.keyId).toBe(second.id)
        expect(store.view.alignPanel.target).toBe('key')
        expect(commit).not.toHaveBeenCalled()
      } finally {
        window.removeEventListener('error', onError)
      }
    },
  )

  it.each([
    { gesture: 'drag', shift: false },
    { gesture: 'drag', shift: true },
    { gesture: 'cancel', shift: true },
    { gesture: 'group click', shift: false },
    { gesture: 'group click', shift: true },
  ])(
    'preserves the key object during a $gesture gesture (Shift: $shift)',
    ({ gesture, shift }) => {
      const first = requireValue(store.element.add('rect', { x: 10, y: 15 }))
      const second = requireValue(store.element.add('rect', { x: 60, y: 15 }))
      store.selection.set([first.id, second.id])
      store.selection.setKeyId(first.id)

      beginMoveDrag(
        store,
        pointerEvent('pointerdown', 60, 15, shift),
        second.id,
        store.page.active,
        { selectOnClick: gesture !== 'group click' },
      )
      if (gesture === 'drag') {
        dispatchPointer('pointermove', 70, 15, shift)
      }
      dispatchPointer(
        gesture === 'cancel' ? 'pointercancel' : 'pointerup',
        70,
        15,
        shift,
      )

      expect(store.selection.keyId).toBe(first.id)
      expect(store.selection.ids).toEqual([first.id, second.id])
    },
  )

  it('adds an unselected element and removes a selected element with Shift-click', () => {
    const first = requireValue(store.element.add('rect'))
    const second = requireValue(store.element.add('rect'))
    const third = requireValue(store.element.add('rect'))
    store.selection.set([first.id, second.id])
    store.selection.setKeyId(first.id)
    const commit = vi.spyOn(store.history, 'commit')

    for (const node of [third, second]) {
      beginMoveDrag(
        store,
        pointerEvent('pointerdown', 0, 0, true),
        node.id,
        store.page.active,
      )
      dispatchPointer('pointerup', 0, 0)
    }

    expect(store.selection.ids).toEqual([first.id, third.id])
    expect(store.selection.keyId).toBe(first.id)
    expect(commit).not.toHaveBeenCalled()
  })

  it('clears the key object when Shift-clicking it and can empty the selection', () => {
    const first = requireValue(store.element.add('rect'))
    const second = requireValue(store.element.add('rect'))
    store.selection.set([first.id, second.id])
    store.selection.setKeyId(first.id)

    for (const node of [first, second]) {
      beginMoveDrag(
        store,
        pointerEvent('pointerdown', 0, 0, true),
        node.id,
        store.page.active,
      )
      dispatchPointer('pointerup', 0, 0, true)
      expect(store.selection.has(node.id)).toBe(false)
      expect(store.selection.keyId).toBeNull()
    }
    expect(store.selection.ids).toEqual([])
  })

  it('selects an unselected element without assigning it as a key object', () => {
    const first = requireValue(store.element.add('rect'))
    const second = requireValue(store.element.add('rect'))
    const third = requireValue(store.element.add('rect'))
    store.selection.set([first.id, second.id])
    store.selection.setKeyId(first.id)

    beginMoveDrag(
      store,
      pointerEvent('pointerdown', 0, 0),
      third.id,
      store.page.active,
    )
    dispatchPointer('pointerup', 0, 0)

    expect(store.selection.ids).toEqual([third.id])
    expect(store.selection.keyId).toBeNull()
  })
})

describe('creation snapping', () => {
  it.each(['rect', 'line'])(
    'snaps %s anchors and endpoints to elements',
    (type) => {
      store.view.updateSettings({ snapToElements: true })
      store.element.add('rect', { height: 30, width: 40, x: 20, y: 20 })
      beginCreateDrag(
        store,
        pointerEvent('pointerdown', 20.3, 80),
        type,
        store.page.active,
        getEditorContext(),
      )
      dispatchPointer('pointermove', 59.7, 50.3)

      const draft = requireValue(store.element.draftElement)
      expect(draft.x).toBe(20)
      expect(draft.y).toBe(50)
      expect(draft.width).toBe(40)
      expect(store.view.snapLines).toEqual({
        h: [50],
        pageId: store.page.active.id,
        v: [60],
      })
      if (type === 'line') {
        expect(draft.points).toEqual([
          { x: 20, y: 80 },
          { x: 60, y: 50 },
        ])
      }
      dispatchPointer('pointerup', 60, 50)
      expect(store.view.snapLines).toEqual({ h: [], pageId: '', v: [] })
      expect(store.element.draftElement).toBeNull()
    },
  )

  it('reads Shift during the gesture and hides lines invalidated by angle constraints', () => {
    store.view.updateSettings({ snapToElements: true })
    store.element.add('rect', { height: 20, width: 40, x: 20, y: 20 })
    beginCreateDrag(
      store,
      pointerEvent('pointerdown', 80, 90),
      'line',
      store.page.active,
      getEditorContext(),
    )
    dispatchPointer('pointermove', 59.8, 40.2, true)
    const points = requireValue(requireValue(store.element.draftElement).points)
    expect(points[1].x).toBeCloseTo(points[0].x)
    expect(store.view.snapLines.v).toEqual([])
  })

  it.each(['create', 'endpoint'] as const)(
    'immediately applies and releases Shift without moving the pointer (%s)',
    (gesture) => {
      const page = store.page.active
      const left = 50.004
      store.view.updateSettings({ snapToMargins: true })
      store.page.update(page.id, {
        margins: { bottom: 0, left, right: 0, top: 0 },
        templateId: NO_TEMPLATE_ID,
      })
      const node =
        gesture === 'endpoint'
          ? requireValue(
              store.element.add('line', {
                points: [
                  { x: 20, y: 20 },
                  { x: 40, y: 20 },
                ],
              }),
            )
          : undefined
      if (node) {
        beginPointDrag(
          store,
          pointerEvent('pointerdown', 40, 20),
          node.id,
          1,
          page,
        )
      } else {
        beginCreateDrag(
          store,
          pointerEvent('pointerdown', 20, 20),
          'line',
          page,
          getEditorContext(),
        )
      }
      const readPoints = () =>
        requireValue((node ?? store.element.draftElement)?.points)

      dispatchPointer('pointermove', 50, 43)
      const freePoints = [
        { x: 20, y: 20 },
        { x: 50, y: 43 },
      ]
      expect(readPoints()).toEqual(freePoints)
      expect(store.view.snapLines.v).toEqual([left])
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Shift', shiftKey: true }),
      )
      const end = readPoints()[1]
      expect(end.x).toBeCloseTo(end.y)
      expect(end.x).toBeGreaterThan(20)
      expect(store.view.snapLines.v).toEqual([])
      window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Shift' }))
      expect(readPoints()).toEqual(freePoints)
      expect(store.view.snapLines.v).toEqual([left])
      dispatchPointer('pointerup', 50, 43)
    },
  )

  it('cancels creation without committing a draft or retaining snap hints', async () => {
    const page = store.page.active
    store.view.updateSettings({ snapToElements: true })
    store.element.add('rect', { height: 30, width: 40, x: 20, y: 20 })
    beginCreateDrag(
      store,
      pointerEvent('pointerdown', 10, 80),
      'line',
      page,
      getEditorContext(),
    )
    dispatchPointer('pointermove', 59.7, 50.3)
    expect(store.view.snapLines.v).toEqual([60])
    dispatchPointer('pointercancel', 60, 50)
    store.view.setZoom(2)
    await nextTick()
    await nextTick()
    expect(page.elements).toHaveLength(1)
    expect(store.element.draftElement).toBeNull()
    expect(store.view.snapLines).toEqual({ h: [], pageId: '', v: [] })
  })
})

describe('resize geometry', () => {
  it.each([false, true])(
    'keeps a text edge under the pointer across frames (template: %s)',
    async (templateEditing) => {
      if (templateEditing) {
        const template = store.template.create()
        store.template.enterEdit(template.id)
      }
      const page = store.scope.active
      const node = requireValue(
        store.element.add('text', { height: 20, width: 80, x: 10, y: 10 }),
      )
      store.selection.set([node.id])
      const commit = vi.spyOn(store.history, 'commit')

      beginResizeDrag(store, pointerEvent('pointerdown', 90, 20), 'e', page)
      for (const x of [95, 100, 100, 100, 105, 90, 85, 85, 100]) {
        dispatchPointer('pointermove', x, 20)
        expect(node).toMatchObject({ height: 20, width: x - 10, x: 10, y: 10 })
        expect(store.canvas.getPage(page.id)?.elements[0].width).toBe(x - 10)
        await nextTick()
      }
      dispatchPointer('pointerup', 100, 20)
      expect(commit).toHaveBeenCalledTimes(1)
      store.history.undo()
      expect(store.element.get(node.id)?.width).toBe(80)
    },
  )
})

describe('resize modifiers', () => {
  it('applies and releases Shift ratio locking during an active resize', () => {
    const page = store.page.active
    const node = requireValue(
      store.element.add('rect', { height: 10, width: 20, x: 10, y: 10 }),
    )
    store.selection.set([node.id])

    beginResizeDrag(store, pointerEvent('pointerdown', 30, 20), 'se', page)
    dispatchPointer('pointermove', 50, 25, true)
    expect(node.width / node.height).toBeCloseTo(2)

    dispatchPointer('pointermove', 50, 25, false)
    expect(node.width).toBeCloseTo(40)
    expect(node.height).toBeCloseTo(15)
    dispatchPointer('pointerup', 50, 25, false)
  })
})

describe('rotation modifiers', () => {
  it.each([false, true])(
    'updates the rotation immediately when Shift changes (initially pressed: %s)',
    async (initialShift) => {
      const page = store.page.active
      const node = requireValue(
        store.element.add('rect', { height: 20, width: 20, x: 10, y: 10 }),
      )
      const commit = vi.spyOn(store.history, 'commit')

      beginRotateDrag(
        store,
        pointerEvent('pointerdown', 30, 20, initialShift),
        node.id,
        page,
      )
      dispatchPointer('pointermove', 30, 25, initialShift)
      expect(node.rotation).toBe(initialShift ? 30 : 26.6)

      window.dispatchEvent(
        new KeyboardEvent(initialShift ? 'keyup' : 'keydown', {
          key: 'Shift',
          shiftKey: !initialShift,
        }),
      )
      expect(node.rotation).toBe(initialShift ? 26.6 : 30)

      store.view.setZoom(2)
      await nextTick()
      await nextTick()
      store.view.setZoom(1)
      await nextTick()
      await nextTick()
      expect(node.rotation).toBe(initialShift ? 26.6 : 30)

      dispatchPointer('pointerup', 30, 25, !initialShift)
      expect(commit).toHaveBeenCalledTimes(1)
      window.dispatchEvent(
        new KeyboardEvent(initialShift ? 'keydown' : 'keyup', {
          key: 'Shift',
          shiftKey: initialShift,
        }),
      )
      expect(node.rotation).toBe(initialShift ? 26.6 : 30)
    },
  )
})

describe('guide dragging', () => {
  it('discards a ruler click without losing the redo history', () => {
    store.guide.add(store.page.active.id, 'vertical', 20)
    store.history.undo()
    const page = store.page.active
    const guide = requireValue(
      store.guide.add(page.id, 'horizontal', -10, { transient: true }),
    )

    beginGuideDrag(store, pointerEvent('pointerdown', 10, -10), page, guide, {
      discardIfUnmoved: true,
    })
    expect(store.view.draggingGuide).toEqual({
      guideId: guide.id,
      pageId: page.id,
    })
    dispatchPointer('pointerup', 10, -10)

    expect(store.view.draggingGuide).toBeNull()
    expect(page.guides).toEqual([])
    expect(store.history.canRedo).toBe(true)
    store.history.redo()
    expect(store.page.active.guides[0]?.position).toBe(20)
  })

  it('commits a ruler drag as one undoable edit', () => {
    const page = store.page.active
    const guide = requireValue(
      store.guide.add(page.id, 'horizontal', -10, { transient: true }),
    )
    beginGuideDrag(store, pointerEvent('pointerdown', 10, -10), page, guide, {
      discardIfUnmoved: true,
    })
    dispatchPointer('pointermove', 10, 20)
    dispatchPointer('pointermove', 10, 30)
    dispatchPointer('pointerup', 10, 30)

    expect(store.view.draggingGuide).toBeNull()
    expect(store.guide.get(page.id, guide.id)?.position).toBe(30)
    store.history.undo()
    expect(store.page.active.guides).toEqual([])
    store.history.redo()
    expect(store.page.active.guides[0]?.position).toBe(30)
  })

  it('clears the overlay on cancellation and document replacement', () => {
    const page = store.page.active
    const guide = requireValue(store.guide.add(page.id, 'horizontal', 20))
    beginGuideDrag(store, pointerEvent('pointerdown', 10, 20), page, guide)
    dispatchPointer('pointercancel', 10, 20)
    expect(store.view.draggingGuide).toBeNull()

    beginGuideDrag(store, pointerEvent('pointerdown', 10, 20), page, guide)
    store.document.create()
    expect(store.view.draggingGuide).toBeNull()
  })
})

describe('Shift-constrained moves', () => {
  it('locks a multiple selection horizontally, including with grid snapping', () => {
    const page = store.page.active
    const first = requireValue(
      store.element.add('rect', { height: 2, width: 2, x: 13, y: 17 }),
    )
    const second = requireValue(
      store.element.add('rect', { height: 2, width: 2, x: 23, y: 27 }),
    )
    store.selection.set([first.id, second.id])
    store.view.updateSettings({ gridSize: 10, snapToGrid: true })

    beginMoveDrag(
      store,
      pointerEvent('pointerdown', 13, 17, true),
      first.id,
      page,
    )
    dispatchPointer('pointermove', 36, 25, true)
    expect(first).toMatchObject({ x: 40, y: 17 })
    expect(second).toMatchObject({ x: 50, y: 27 })

    dispatchPointer('pointermove', 52, 92, true)
    expect(first).toMatchObject({ x: 50, y: 17 })
    expect(second).toMatchObject({ x: 60, y: 27 })
    dispatchPointer('pointerup', 52, 92, true)

    store.history.undo()
    expect(store.element.get(first.id)).toMatchObject({ x: 13, y: 17 })
    expect(store.element.get(second.id)).toMatchObject({ x: 23, y: 27 })
  })

  it('reprojects immediately when pressing and releasing Shift during a move', () => {
    const page = store.page.active
    const node = requireValue(
      store.element.add('rect', { height: 2, width: 2, x: 13, y: 17 }),
    )
    beginMoveDrag(store, pointerEvent('pointerdown', 13, 17), node.id, page)
    dispatchPointer('pointermove', 25, 42)
    expect(node).toMatchObject({ x: 25, y: 42 })

    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Shift', shiftKey: true }),
    )
    expect(node).toMatchObject({ x: 13, y: 42 })
    expect(store.view.snapLines.v).toEqual([])

    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Shift' }))
    expect(node).toMatchObject({ x: 25, y: 42 })
    dispatchPointer('pointerup', 25, 42)
  })
})

describe('dragging across viewport changes', () => {
  it('routes viewport callback errors to the owning editor runtime', async () => {
    const errors = createErrorRuntime({ report: vi.fn() })
    const capture = vi.spyOn(errors, 'capture')
    const failure = new Error('Viewport refresh failed')
    const onMove = vi.fn()
    bindEditorErrors(store, errors)
    const drag = startStagePointerDrag(store, {
      onMove,
      pointerId: 1,
      startPoint: { x: 0, y: 0 },
      tag: 'test',
      target,
    })

    dispatchPointer('pointermove', 10, 15)
    onMove.mockImplementation(() => {
      throw failure
    })
    store.view.setZoom(2)
    await nextTick()
    await nextTick()

    expect(capture).toHaveBeenCalledExactlyOnceWith(failure, {
      metadata: { tag: 'test' },
      source: 'drag.viewport',
    })
    drag()
  })

  it.each(['move', 'point', 'resize', 'rotate', 'guide'])(
    'preserves %s geometry when zooming around its current endpoint',
    async (interaction) => {
      const page = store.page.active
      const node = requireValue(
        store.element.add(interaction === 'point' ? 'line' : 'rect', {
          height: 20,
          width: 30,
          x: 10,
          y: 15,
        }),
      )
      store.selection.set([node.id])
      const event = pointerEvent('pointerdown', 40, 35)
      switch (interaction) {
        case 'guide': {
          const guide = requireValue(store.guide.add(page.id, 'horizontal', 35))
          beginGuideDrag(store, event, page, guide)
          break
        }
        case 'move':
          beginMoveDrag(store, event, node.id, page)
          break
        case 'point':
          beginPointDrag(store, event, node.id, 1, page)
          break
        case 'resize':
          beginResizeDrag(store, event, 'se', page)
          break
        case 'rotate':
          beginRotateDrag(store, event, node.id, page)
          break
      }
      dispatchPointer('pointermove', 55, 65)
      const geometry = JSON.stringify(store.document.data)
      const layout = requireValue(store.view.getLayout(page.id))
      store.view.setZoom(2)
      origin = {
        x: origin.x - (layout.x + 55) * PX_PER_MM,
        y: origin.y - (layout.y + 65) * PX_PER_MM,
      }
      await nextTick()
      await nextTick()
      expect(JSON.stringify(store.document.data)).toBe(geometry)
      dispatchPointer('pointermove', 60, 75)
      expect(JSON.stringify(store.document.data)).not.toBe(geometry)
      dispatchPointer('pointerup', 60, 75)
    },
  )

  it.each(['rect', 'line', 'marquee'])(
    'keeps the %s anchor fixed and refreshes the endpoint without another pointermove',
    async (type) => {
      const page = store.page.active
      const begin = pointerEvent('pointerdown', 10, 15)
      if (type === 'marquee') {
        store.element.add('rect', { height: 5, width: 5, x: 30, y: 35 })
        beginMarqueeDrag(store, begin, page)
      } else {
        beginCreateDrag(store, begin, type, page, getEditorContext())
      }
      dispatchPointer('pointermove', 50, 60)
      const layout = requireValue(store.view.getLayout(page.id))
      store.view.setZoom(2)
      origin = {
        x: origin.x - (layout.x + 50) * PX_PER_MM,
        y: origin.y - (layout.y + 60) * PX_PER_MM,
      }
      await nextTick()
      await nextTick()

      const rect =
        type === 'marquee'
          ? requireValue(store.view.marquee).rect
          : requireValue(store.element.draftElement)
      expect(rect.x).toBeCloseTo(10)
      expect(rect.y).toBeCloseTo(15)
      expect(rect.width).toBeCloseTo(40)
      expect(rect.height).toBeCloseTo(45)

      origin = {
        x: origin.x - 20 * store.view.pxPerMm,
        y: origin.y - 10 * store.view.pxPerMm,
      }
      store.view.setScrollPos({
        left: 20 * store.view.pxPerMm,
        top: 10 * store.view.pxPerMm,
      })
      await nextTick()
      await nextTick()
      const scrolled =
        type === 'marquee'
          ? requireValue(store.view.marquee).rect
          : requireValue(store.element.draftElement)
      expect(scrolled.width).toBeCloseTo(60)
      expect(scrolled.height).toBeCloseTo(55)
      dispatchPointer('pointerup', 70, 70)
      store.view.setZoom(1)
      await nextTick()
      await nextTick()
      expect(store.element.draftElement).toBeNull()
      expect(store.view.marquee).toBeNull()
      if (type === 'marquee') {
        expect(store.selection.ids).toHaveLength(1)
      } else {
        expect(requireValue(page.elements.at(-1)).width).toBeCloseTo(60)
      }
    },
  )
})
