// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { nextTick } from 'vue'

import type { PageNode } from '@/core/types'

import { registerBuiltinElements } from '@/elements'

import SelectionOverlay from '../components/stage/selection-overlay.vue'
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

function mountOverlay(page: PageNode) {
  const wrapper = mount(SelectionOverlay, {
    props: { page, pxPerMm: 4 },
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

    expect(firstOverlay.find('.border-dashed').exists()).toBe(true)
    expect(firstOverlay.findAll('.pointer-events-auto')).toHaveLength(4)
    expect(secondOverlay.find('.border-dashed').exists()).toBe(false)
    expect(secondOverlay.find('.z-canvas-selection-member').exists()).toBe(
      false,
    )
    expect(secondOverlay.find('.pointer-events-auto').exists()).toBe(false)
  })
})
