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

function clickCreate(type: string, x: number, y: number): void {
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
  it.each(['table', 'rect', 'qrcode'])(
    'uses the resolved %s dimensions and centers its selection bounds',
    (type) => {
      const store = useEditorStore()
      const expected = createElement(type)
      clickCreate(type, 100, 100)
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
    const page = getPage()
    const expected = createElement('table')
    clickCreate('table', page.width, page.height)

    expect(page.elements[0]).toMatchObject({
      height: expected.height,
      x: round(page.width - expected.width),
      y: round(page.height - expected.height),
    })
  })
})
