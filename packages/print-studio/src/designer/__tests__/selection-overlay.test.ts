// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { nextTick } from 'vue'

import type { PageNode } from '../../core/types'

import { translateNodePatch } from '../../core/geometry'
import { getElementLayoutBounds } from '../../core/layout-bounds'
import { registerBuiltinElements } from '../../elements'
import { createAnchor } from '../../elements/pen/geometry'
import PageView from '../components/stage/page-view.vue'
import SelectionOverlay from '../components/stage/selection-overlay.vue'
import { getEditorElements } from '../services/editor-resources'
import { getStageService } from '../services/stage-service'
import { useEditorStore } from '../stores/editor-store'

let pinia: ReturnType<typeof createPinia>
const disposers: (() => void)[] = []

beforeEach(() => {
  localStorage.clear()
  pinia = createPinia()
  setActivePinia(pinia)
  registerBuiltinElements()
  useEditorStore().document.create()
  useEditorStore().view.setTool('select')
})

afterEach(() => {
  for (const dispose of disposers.splice(0).reverse()) {
    dispose()
  }
  disposePinia(pinia)
})

function mountOverlay(page: PageNode, layer: 'controls' | 'move' = 'controls') {
  const wrapper = mount(SelectionOverlay, {
    props: { layer, page, pxPerMm: 4 },
  })
  disposers.push(() => wrapper.unmount())
  return wrapper
}

function addElement(type: string, pageId: string) {
  const store = useEditorStore()
  const node = store.element.add(type, {}, pageId)
  if (!node) {
    throw new Error('Expected an element on the requested page')
  }
  return node
}

describe('page selection overlay', () => {
  it('bounds the painted pen stroke without including control handles', async () => {
    const store = useEditorStore()
    const page = store.page.active
    const first = createAnchor({ x: 0, y: 5 })
    first.incoming = { x: -1000, y: -1000 }
    const last = createAnchor({ x: 20, y: 5 })
    last.outgoing = { x: 1000, y: 1000 }
    const node = store.element.add('pen-path', {
      height: 20,
      props: {
        anchors: [first, last],
        strokeWidth: 4,
        viewHeight: 10,
        viewWidth: 20,
      },
      width: 20,
      x: 15,
      y: 20,
    })
    if (!node) {
      throw new Error('Missing pen fixture')
    }
    store.selection.set([node.id])
    const wrapper = mountOverlay(page)
    const box = wrapper.get<HTMLElement>('.z-canvas-selection').element.style
    expect([box.width, box.height, box.transform]).toEqual([
      '96px',
      '32px',
      'translate3d(52px, 104px, 0px)',
    ])
    store.element.updateProps(node.id, { strokeWidth: 8 })
    await nextTick()
    expect([box.width, box.height, box.transform]).toEqual([
      '112px',
      '64px',
      'translate3d(44px, 88px, 0px)',
    ])
  })

  it('aligns the painted pen edge to the page', () => {
    const store = useEditorStore()
    const node = store.element.add('pen-path', {
      height: 20,
      props: {
        anchors: [createAnchor({ x: 0, y: 5 }), createAnchor({ x: 20, y: 5 })],
        strokeWidth: 4,
        viewHeight: 10,
        viewWidth: 20,
      },
      rotation: 90,
      width: 20,
      x: 15,
      y: 20,
    })
    if (!node) {
      throw new Error('Missing pen fixture')
    }
    store.selection.set([node.id])
    store.element.align('left', { target: 'page' })
    expect(
      getElementLayoutBounds(node, getEditorElements(store)).x,
    ).toBeCloseTo(0)
  })
  it.each(['rect', 'line'])(
    'renders selected %s only on its own page and reacts to selection changes',
    async (type) => {
      const store = useEditorStore()
      const firstPage = store.page.active
      const firstNode = addElement(type, firstPage.id)
      store.page.add(210, 297)
      const secondPage = store.page.active
      const secondNode = addElement(type, secondPage.id)
      const firstOverlay = mountOverlay(firstPage)
      const secondOverlay = mountOverlay(secondPage)

      store.selection.set([firstNode.id])
      await nextTick()
      expect(firstOverlay.find('.z-canvas-selection').exists()).toBe(true)
      expect(secondOverlay.find('.z-canvas-selection').exists()).toBe(false)
      expect(secondOverlay.find('.pointer-events-auto').exists()).toBe(false)

      store.selection.set([secondNode.id])
      await nextTick()
      expect(firstOverlay.find('.z-canvas-selection').exists()).toBe(false)
      expect(firstOverlay.find('.pointer-events-auto').exists()).toBe(false)
      expect(secondOverlay.find('.z-canvas-selection').exists()).toBe(true)

      store.element.update(secondNode.id, { visible: false })
      await nextTick()
      expect(secondOverlay.find('.z-canvas-selection').exists()).toBe(false)
    },
  )

  it('keeps multi-selection bounds and handles on the owning page', async () => {
    const store = useEditorStore()
    const firstPage = store.page.active
    const firstNode = addElement('rect', firstPage.id)
    const secondNode = addElement('line', firstPage.id)
    store.page.add(210, 297)
    const secondPage = store.page.active
    const firstOverlay = mountOverlay(firstPage)
    const secondOverlay = mountOverlay(secondPage)

    store.selection.set([firstNode.id, secondNode.id])
    await nextTick()

    expect(firstOverlay.find('[stroke-dasharray]').exists()).toBe(true)
    expect(firstOverlay.findAll('.pointer-events-auto')).toHaveLength(4)
    expect(secondOverlay.find('[stroke-dasharray]').exists()).toBe(false)
    expect(secondOverlay.find('.z-canvas-selection-member').exists()).toBe(
      false,
    )
    expect(secondOverlay.find('.pointer-events-auto').exists()).toBe(false)
  })

  it('clips page content without clipping selection outlines or handles', async () => {
    const store = useEditorStore()
    const page = store.page.active
    const node = addElement('rect', page.id)
    store.element.update(node.id, { x: -50, y: -40 })
    store.selection.set([node.id])
    const wrapper = mount(PageView, {
      props: { offsetX: 0, offsetY: 0, page, pxPerMm: 4 },
    })
    disposers.push(() => wrapper.unmount())
    await nextTick()

    const surface = wrapper.get('[data-test-part="page-surface"]')
    const content = wrapper.get('[data-test-part="page-view__content"]')
    const selection = wrapper.get('.z-canvas-selection')
    expect(surface.classes()).not.toContain('overflow-hidden')
    expect(content.classes()).toContain('overflow-hidden')
    expect(content.findComponent(SelectionOverlay).exists()).toBe(false)
    const moveArea = wrapper.get('[data-test-part="selection-overlay__move"]')
    expect(moveArea.element.parentElement).toBe(surface.element)
    expect(moveArea.classes()).toContain('-z-1')
    expect(selection.element.parentElement).toBe(surface.element)
    expect(selection.attributes('style')).toContain(
      'translate3d(-200px, -160px, 0px)',
    )
    expect(wrapper.findAll('.pointer-events-auto')).toHaveLength(9)
  })

  it.each([
    ['single', 'outline'],
    ['multiple', 'outline'],
    ['point', 'outline'],
    ['single', 'center'],
    ['multiple', 'center'],
  ])(
    'moves an off-page %s selection back through its %s',
    async (mode, target) => {
      const store = useEditorStore()
      const page = store.page.active
      const node = addElement(mode === 'point' ? 'line' : 'rect', page.id)
      const selectedIds = [node.id]
      if (mode === 'multiple') {
        selectedIds.push(addElement('rect', page.id).id)
      }
      store.selection.set(selectedIds)
      store.element.update(
        node.id,
        translateNodePatch(node, -50 - node.x, -40 - node.y),
      )
      store.view.updateSettings({
        snapToElements: false,
        snapToGrid: false,
        snapToGuides: false,
        snapToMargins: false,
      })
      const content = document.createElement('div')
      const service = getStageService(store)
      service.registerStageElements(null, content)
      disposers.push(() => service.registerStageElements(null, null))
      const wrapper = mountOverlay(
        page,
        target === 'center' ? 'move' : 'controls',
      )
      const moveArea = wrapper.get(
        target === 'center'
          ? '[data-test-part="selection-overlay__move"]'
          : '.z-canvas-selection svg rect, .z-canvas-selection line',
      )
      const initialX = store.element.get(node.id)?.x ?? 0
      const initialY = store.element.get(node.id)?.y ?? 0
      moveArea.element.dispatchEvent(
        new MouseEvent('pointerdown', {
          bubbles: true,
          button: 0,
          clientX: 0,
          clientY: 0,
        }),
      )
      window.dispatchEvent(
        new MouseEvent('pointermove', { clientX: 240, clientY: 200 }),
      )
      window.dispatchEvent(new MouseEvent('pointerup'))
      await nextTick()

      expect(store.element.get(node.id)?.x).toBeGreaterThan(initialX)
      expect(store.element.get(node.id)?.y).toBeGreaterThan(initialY)
      expect(store.selection.ids).toEqual(selectedIds)
      store.history.undo()
      expect(store.element.get(node.id)?.x).toBe(initialX)
      expect(store.element.get(node.id)?.y).toBe(initialY)
    },
  )

  it.each(['locked', 'hidden', 'hand', 'space', 'point'])(
    'does not add a rectangular move area for %s selections',
    async (reason) => {
      const store = useEditorStore()
      const page = store.page.active
      const node = addElement(reason === 'point' ? 'line' : 'rect', page.id)
      store.selection.set([node.id])
      const wrapper = mountOverlay(page, 'move')
      if (reason === 'locked') {
        store.element.update(node.id, { locked: true })
      }
      if (reason === 'hidden') {
        store.element.update(node.id, { visible: false })
      }
      if (reason === 'hand') {
        store.view.setTool('hand')
      }
      if (reason === 'space') {
        store.view.setSpacePanning(true)
      }
      await nextTick()

      expect(
        wrapper.find('[data-test-part="selection-overlay__move"]').exists(),
      ).toBe(false)
    },
  )
})
