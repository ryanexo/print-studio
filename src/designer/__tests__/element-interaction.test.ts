// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

import { registerBuiltinElements } from '@/elements'

import ElementRenderer from '../components/stage/element-renderer.vue'
import { getEditorContext } from '../context/editor-context'
import { beginMoveDrag } from '../interactions/move'
import { elementPreviewsPlugin } from '../plugins/element-previews'
import { useEditorStore } from '../stores/editor-store'

vi.mock('../interactions/move', () => {
  return { beginMoveDrag: vi.fn() }
})

let pinia: ReturnType<typeof createPinia>
const disposers: (() => void)[] = []

beforeEach(() => {
  localStorage.clear()
  pinia = createPinia()
  setActivePinia(pinia)
  registerBuiltinElements()
  useEditorStore().document.create()
  useEditorStore().view.setTool('select')
  const dispose = elementPreviewsPlugin.setup(getEditorContext())
  if (dispose) {
    disposers.push(dispose)
  }
})

afterEach(() => {
  for (const dispose of disposers.splice(0).reverse()) {
    dispose()
  }
  vi.restoreAllMocks()
  vi.clearAllMocks()
  disposePinia(pinia)
})

function mountElement(type: string, isDraft = false) {
  const store = useEditorStore()
  const added = store.element.add(type)
  if (!added) {
    throw new Error('Expected an element on the active page')
  }
  const node = store.element.get(added.id)
  const page = store.page.active
  if (!node || !page) {
    throw new Error('Expected the element and its page in the document')
  }
  store.selection.clear()
  const wrapper = mount(ElementRenderer, {
    props: {
      index: 0,
      isDraft,
      node,
      page,
      pxPerMm: 4,
    },
  })
  disposers.push(() => wrapper.unmount())
  return { node, store, wrapper }
}

describe.each(['line', 'rect', 'text'])('%s canvas interaction', (type) => {
  it.each(['locked', 'draft', 'creation-tool'])(
    'blocks all interaction when disabled by %s',
    async (reason) => {
      const { node, store, wrapper } = mountElement(type, reason === 'draft')
      const openMenu = vi.spyOn(store.ui, 'openContextMenu')
      if (reason === 'locked') {
        store.element.update(node.id, { locked: true })
      }
      if (reason === 'creation-tool') {
        store.view.setTool('element:rect')
      }
      await nextTick()

      expect(wrapper.classes()).toContain('element-interaction-disabled')
      const target = wrapper.find('svg line:last-child').exists()
        ? wrapper.find('svg line:last-child')
        : wrapper
      target.element.dispatchEvent(
        new MouseEvent('pointerdown', { bubbles: true, button: 0 }),
      )
      await wrapper.trigger('pointerenter')
      await target.trigger('dblclick')
      await target.trigger('contextmenu')

      expect(beginMoveDrag).not.toHaveBeenCalled()
      expect(store.selection.ids).toEqual([])
      expect(store.selection.hoverId).toBeNull()
      expect(store.selection.editingId).toBeNull()
      expect(openMenu).not.toHaveBeenCalled()
    },
  )

  it('restores interaction after unlocking without remounting', async () => {
    const { node, store, wrapper } = mountElement(type)
    store.element.update(node.id, { locked: true })
    await nextTick()
    expect(wrapper.classes()).toContain('element-interaction-disabled')

    store.element.toggleFlag(node.id, 'locked')
    await nextTick()
    expect(wrapper.classes()).not.toContain('element-interaction-disabled')
    await wrapper.trigger('pointerenter')
    wrapper.element.dispatchEvent(
      new MouseEvent('pointerdown', { bubbles: true, button: 0 }),
    )

    expect(store.selection.hoverId).toBe(node.id)
    expect(beginMoveDrag).toHaveBeenCalledOnce()
  })

  it('keeps selected elements interactive under creation tools', async () => {
    const { node, store, wrapper } = mountElement(type)
    store.selection.set([node.id])
    store.view.setTool('element:rect')
    await nextTick()

    expect(wrapper.classes()).not.toContain('element-interaction-disabled')
    wrapper.element.dispatchEvent(
      new MouseEvent('pointerdown', { bubbles: true, button: 0 }),
    )
    expect(beginMoveDrag).toHaveBeenCalledOnce()
  })
})
