// @vitest-environment jsdom
import { createPinia, disposePinia } from 'pinia'
import { afterEach, assert, beforeEach, describe, expect, it } from 'vitest'

import type { PastePosition } from '../../designer-types'

import { NO_TEMPLATE_ID } from '../../core/document-model'
import { getLayoutBounds } from '../../core/layout-bounds'
import { registerBuiltinElements } from '../../elements'
import { defineEditorStore } from '../stores/editor-store'
import { RULER_THICKNESS_PX } from '../stores/types'

const useStore = defineEditorStore({
  persistPreferences: false,
  storage: false,
})
let pinia: ReturnType<typeof createPinia>
let store: ReturnType<typeof useStore>

beforeEach(() => {
  registerBuiltinElements()
  pinia = createPinia()
  store = useStore(pinia)
  store.document.create()
  store.page.update(store.page.activeId, {
    height: 100,
    templateId: NO_TEMPLATE_ID,
    width: 100,
  })
  store.page.move(store.page.activeId, { x: 100, y: 100 })
})

afterEach(() => disposePinia(pinia))

function setViewportCenter(x: number, y: number): void {
  store.view.setZoom(2)
  const size = 100
  const ruler = RULER_THICKNESS_PX
  store.view.setViewportSize({ height: size, width: size })
  store.view.setScrollPos({
    left: x * store.view.pxPerMm - (size - ruler) / 2,
    top: y * store.view.pxPerMm - (size - ruler) / 2,
  })
}

describe('paste positioning', () => {
  it('centers the whole selection in the scrolled, zoomed viewport and moves line vertices with it', () => {
    const rect = store.element.add('rect', {
      height: 10,
      rotation: 90,
      width: 20,
      x: 10,
      y: 10,
    })
    assert(rect)
    const line = store.element.add('line', {
      points: [
        { x: 40, y: 40 },
        { x: 60, y: 40 },
      ],
    })
    assert(line)
    store.selection.set([rect.id, line.id])
    store.clipboard.copy()
    setViewportCenter(160, 170)

    store.clipboard.paste()

    const [pastedRect, pastedLine] = store.selection.nodes
    const bounds = getLayoutBounds(store.selection.nodes)
    assert(bounds)
    expect(bounds.x + bounds.width / 2).toBeCloseTo(60)
    expect(bounds.y + bounds.height / 2).toBeCloseTo(70)
    expect(pastedRect.rotation).toBe(90)
    expect(pastedLine.points).toEqual([
      { x: 62.5, y: 87.5 },
      { x: 82.5, y: 87.5 },
    ])
    store.history.undo()
    expect(store.page.active.elements).toHaveLength(2)
  })

  it('uses the copied document coordinates for in-place paste, even after moving the source page', () => {
    const first = store.page.activeId
    const node = store.element.add('rect', {
      height: 10,
      width: 10,
      x: 20,
      y: 25,
    })
    assert(node)
    store.selection.set([node.id])
    store.clipboard.copy()
    const second = store.page.add(100, 100)
    store.page.move(first, { x: 300, y: 300 })
    store.page.move(second.id, { x: 110, y: 110 })
    store.page.setActive(second.id)

    store.clipboard.paste('in-place')
    expect(store.selection.primary).toMatchObject({ x: 10, y: 15 })
    store.clipboard.paste('same-page-position')
    expect(store.selection.primary).toMatchObject({ x: 20, y: 25 })
    expect(second.elements).toHaveLength(2)
  })

  it('pastes at the cursor on another page and makes it active', () => {
    const node = store.element.add('rect', { height: 10, width: 10 })
    assert(node)
    store.selection.set([node.id])
    store.clipboard.copy()
    const second = store.page.add(100, 100)
    store.page.move(second.id, { x: 300, y: 300 })
    store.view.setCursorContent({ x: 325, y: 335 })

    store.clipboard.paste('cursor')
    expect(store.page.activeId).toBe(second.id)
    expect(store.selection.primary).toMatchObject({ x: 20, y: 30 })
  })

  it.each<PastePosition>([
    'viewport',
    'cursor',
    'in-place',
    'same-page-position',
  ])(
    'falls back to the active page center if %s placement would be clipped',
    (position) => {
      const node = store.element.add('rect', {
        height: 20,
        width: 20,
        x: 85,
        y: 85,
      })
      assert(node)
      store.selection.set([node.id])
      store.clipboard.copy()
      setViewportCenter(195, 195)
      store.view.setCursorContent({ x: 195, y: 195 })

      store.clipboard.paste(position)
      expect(store.selection.primary).toMatchObject({ x: 40, y: 40 })
    },
  )

  it('keeps a rotated element flush with the page edge despite floating-point error', () => {
    const node = store.element.add('rect', {
      height: 10,
      rotation: 180,
      width: 20,
      x: 0,
      y: 0,
    })
    assert(node)
    store.selection.set([node.id])
    store.clipboard.copy()

    store.clipboard.paste('same-page-position')

    expect(store.selection.primary).toMatchObject({ x: 0, y: 0 })
  })

  it('keeps document spacing between elements copied from multiple pages', () => {
    const first = store.element.add('rect', {
      height: 10,
      width: 10,
      x: 10,
      y: 10,
    })
    assert(first)
    const secondPage = store.page.add(100, 100)
    store.page.move(secondPage.id, { x: 140, y: 150 })
    store.page.setActive(secondPage.id)
    const second = store.element.add('rect', {
      height: 10,
      width: 10,
      x: 15,
      y: 10,
    })
    assert(second)
    store.selection.set([first.id, second.id])
    store.clipboard.copy()

    store.clipboard.paste('same-page-position')

    expect(store.selection.nodes).toMatchObject([
      { x: 10, y: 10 },
      { x: 55, y: 60 },
    ])
  })

  it('centers on the active page when no viewport or cursor is available', () => {
    const node = store.element.add('rect', { height: 20, width: 20 })
    assert(node)
    store.selection.set([node.id])
    store.clipboard.copy()

    store.clipboard.paste()
    expect(store.selection.primary).toMatchObject({ x: 40, y: 40 })
    store.clipboard.paste('cursor')
    expect(store.selection.primary).toMatchObject({ x: 40, y: 40 })
  })
})
