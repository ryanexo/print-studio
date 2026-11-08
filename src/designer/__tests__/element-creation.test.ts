// @vitest-environment jsdom
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { createElement } from '@/core/document-model'
import { PX_PER_MM, round } from '@/core/units'
import { registerBuiltinElements } from '@/elements'

import { beginCreateDrag } from '../interactions/create'
import { registerStageElements } from '../services/stage-service'
import { useEditorStore } from '../stores/editor-store'

let pinia: ReturnType<typeof createPinia>

beforeEach(() => {
  localStorage.clear()
  pinia = createPinia()
  setActivePinia(pinia)
  registerBuiltinElements()
  useEditorStore().document.create()
  registerStageElements(null, document.createElement('div'))
})

afterEach(() => {
  registerStageElements(null, null)
  disposePinia(pinia)
})

function simulateElementCreation(
  type: string,
  x: number,
  y: number,
  dragDistance = 0,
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
  beginCreateDrag(store, event, type, page)

  if (dragDistance > 0) {
    const move = new MouseEvent('pointermove', {
      clientX: event.clientX + dragDistance,
      clientY: event.clientY + dragDistance,
    })
    Object.defineProperty(move, 'pointerId', { value: 1 })
    window.dispatchEvent(move)
  }

  const release = new MouseEvent('pointerup')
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

      expect(getPage().elements).toHaveLength(2)
      expect(store.view.activeTool).toBe(`element:${type}`)

      store.view.updateSettings({ clickToCreate: false })
      simulateElementCreation(type, 150, 150)

      expect(getPage().elements).toHaveLength(2)
    },
  )

  it.each(['rect', 'line'])(
    'draws %s by dragging with click placement disabled',
    (type) => {
      const store = useEditorStore()
      store.history.reset()
      simulateElementCreation(type, 50, 50, 40)

      expect(getPage().elements).toHaveLength(1)
      expect(getPage().elements[0].width).toBeCloseTo(40 / PX_PER_MM, 1)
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
