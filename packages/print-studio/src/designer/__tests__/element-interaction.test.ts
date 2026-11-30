// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

import { registerBuiltinElements } from '../../elements'
import { createAnchor } from '../../elements/pen/geometry'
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

      expect(wrapper.attributes('data-component')).toBe('element-renderer')
      expect(wrapper.attributes('data-interaction-disabled')).toBe('true')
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
    expect(wrapper.attributes('data-component')).toBe('element-renderer')
    expect(wrapper.attributes('data-interaction-disabled')).toBe('true')

    store.element.toggleFlag(node.id, 'locked')
    await nextTick()
    expect(wrapper.attributes('data-component')).toBe('element-renderer')
    expect(wrapper.attributes('data-interaction-disabled')).toBe('false')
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

    expect(wrapper.attributes('data-interaction-disabled')).toBe('false')
    wrapper.element.dispatchEvent(
      new MouseEvent('pointerdown', { bubbles: true, button: 0 }),
    )
    expect(beginMoveDrag).toHaveBeenCalledOnce()
  })
})

describe('draft preview frame', () => {
  it.each(['rect', 'text'])(
    '%s draft shows dashed bounding frame while creating',
    (type) => {
      const { wrapper } = mountElement(type, true)
      expect(wrapper.attributes('data-component')).toBe('element-renderer')
      expect(wrapper.attributes('data-draft-frame')).toBe('true')
    },
  )

  it('point-based draft (line) shows its own shape without bounding frame', () => {
    const { wrapper } = mountElement('line', true)
    expect(wrapper.attributes('data-draft-frame')).toBe('false')
  })
})

describe('hover frame', () => {
  it('follows the painted pen bounds while excluding control handles', async () => {
    const { node, store, wrapper } = mountElement('pen-path')
    const first = createAnchor({ x: 0, y: 5 })
    first.incoming = { x: -1000, y: -1000 }
    const last = createAnchor({ x: 20, y: 5 })
    last.outgoing = { x: 1000, y: 1000 }
    store.element.update(node.id, {
      height: 20,
      props: {
        ...node.props,
        anchors: [first, last],
        strokeWidth: 4,
        viewHeight: 10,
        viewWidth: 20,
      },
      rotation: 45,
      width: 20,
      x: 15,
      y: 20,
    })
    await wrapper.trigger('pointerenter')
    const frame = wrapper.get<HTMLElement>(
      '[data-test-part="element-renderer__hover"]',
    ).element
    expect([
      frame.style.left,
      frame.style.top,
      frame.style.width,
      frame.style.height,
    ]).toEqual(['-8px', '24px', '96px', '32px'])
    expect(wrapper.element.style.transform).toContain('rotate(45deg)')

    store.element.updateProps(node.id, { strokeWidth: 8 })
    await nextTick()
    expect([
      frame.style.left,
      frame.style.top,
      frame.style.width,
      frame.style.height,
    ]).toEqual(['-16px', '8px', '112px', '64px'])
    store.selection.set([node.id])
    await nextTick()
    expect(
      wrapper.find('[data-test-part="element-renderer__hover"]').exists(),
    ).toBe(false)
  })
})

describe('inline-edit tool interaction', () => {
  it('text tool press on unselected text stays in drag mode', async () => {
    const { store, wrapper } = mountElement('text')
    store.view.setTool('element:text')
    await nextTick()

    wrapper.element.dispatchEvent(
      new MouseEvent('pointerdown', { bubbles: true, button: 0 }),
    )

    // 工具在定界框上统一是拖动态：按下即移动，不进入编辑
    expect(beginMoveDrag).toHaveBeenCalledOnce()
    expect(store.selection.editingId).toBeNull()
  })

  it('text tool double-click on text enters inline edit', async () => {
    const { store, wrapper } = mountElement('text')
    store.view.setTool('element:text')
    await nextTick()

    await wrapper.trigger('dblclick')

    expect(store.selection.editingId).not.toBeNull()
  })

  it('text tool double-click on rect does not enter inline edit', async () => {
    const { store, wrapper } = mountElement('rect')
    store.view.setTool('element:text')
    await nextTick()

    await wrapper.trigger('dblclick')

    expect(store.selection.editingId).toBeNull()
    expect(beginMoveDrag).not.toHaveBeenCalled()
  })
})
