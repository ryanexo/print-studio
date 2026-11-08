// @vitest-environment jsdom
import type { Component } from 'vue'

import { mount } from '@vue/test-utils'
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'

import { ZIndexKey } from '@/composables/use-z-index'

import { installDomainCommands } from '../commands/domain-commands'
import { useCommandShortcuts } from '../commands/use-command-shortcuts'
import MenuBar from '../components/bars/menu-bar.vue'
import LayersPanel from '../components/panels/layers-panel.vue'
import CanvasStage from '../components/stage/canvas-stage.vue'
import ElementRenderer from '../components/stage/element-renderer.vue'
import ContextMenu from '../components/ui/context-menu.vue'
import { getEditorContext } from '../context/editor-context'

const ctx = getEditorContext()
const disposers: (() => void)[] = []
let pinia: ReturnType<typeof createPinia>

beforeEach(() => {
  localStorage.clear()
  pinia = createPinia()
  setActivePinia(pinia)
  ctx.store().document.create()
  disposers.push(installDomainCommands(ctx))
})

afterEach(() => {
  for (const dispose of disposers.splice(0).reverse()) {
    dispose()
  }
  for (const id of ctx.commands.ids()) {
    ctx.commands.unregister(id)
  }
  disposePinia(pinia)
  document.body.replaceChildren()
  vi.restoreAllMocks()
})

async function mountScope(component: Component, props = {}) {
  const wrapper = mount(
    defineComponent({
      setup() {
        useCommandShortcuts(ctx)
        return () => h(component, props)
      },
    }),
    {
      attachTo: document.body,
      global: {
        provide: { [ZIndexKey]: ctx.zIndex },
        stubs: { Icon: true, PageView: true, Ruler: true },
      },
    },
  )
  disposers.push(() => wrapper.unmount())
  await nextTick()
  return wrapper
}

function pressKey(
  target: EventTarget,
  key: string,
  options: KeyboardEventInit = {},
) {
  const event = new KeyboardEvent('keydown', {
    bubbles: true,
    cancelable: true,
    code: key,
    key,
    ...options,
  })
  target.dispatchEvent(event)
  return event
}

describe('keyboard scopes', () => {
  it.each(['menu', 'context', 'page'] as const)(
    'closes the %s menu before dispatching the global Escape command',
    async (kind) => {
      const run = vi.fn()
      ctx.commands.register({
        id: 'test.escape',
        run,
        shortcut: 'Escape',
        title: 'Escape',
      })
      const component = {
        context: ContextMenu,
        menu: MenuBar,
        page: CanvasStage,
      }[kind]
      const wrapper = await mountScope(component, {
        menus: [
          {
            items: [{ action: vi.fn(), label: 'Item', type: 'item' }],
            label: 'Test',
          },
        ],
      })
      if (kind === 'menu') {
        await wrapper.find('button').trigger('click')
      } else if (kind === 'context') {
        ctx.store().ui.openContextMenu(10, 10, [])
      } else {
        await wrapper
          .find('.canvas-locator__button:last-of-type')
          .trigger('click')
      }
      await nextTick()

      const first = pressKey(document.body, 'Escape')
      expect(first.defaultPrevented).toBe(true)
      expect(run).not.toHaveBeenCalled()
      await nextTick()
      pressKey(document.body, 'Escape')
      expect(run).toHaveBeenCalledOnce()
    },
  )

  it('commits and cancels layer renaming without leaking keys or confirming IME input', async () => {
    const store = ctx.store()
    const node = store.element.add('text')
    if (!node) {
      throw new Error('Missing text element')
    }
    const originalName = node.name
    const globalEscape = vi.fn()
    ctx.commands.register({
      id: 'test.escape',
      run: globalEscape,
      shortcut: 'Escape',
      title: 'Escape',
    })
    const wrapper = await mountScope(LayersPanel)
    store.selection.setRenamingId(node.id)
    await nextTick()
    const input = wrapper.find('input[type="text"]')
    await input.setValue('Changed')
    pressKey(input.element, 'Enter', { isComposing: true })
    expect(node.name).toBe(originalName)
    pressKey(input.element, 'Escape')
    expect(node.name).toBe(originalName)
    expect(store.selection.renamingId).toBeNull()
    expect(globalEscape).not.toHaveBeenCalled()

    await nextTick()
    store.selection.setRenamingId(node.id)
    await nextTick()
    const reopened = wrapper.find('input[type="text"]')
    await reopened.setValue('Committed')
    pressKey(reopened.element, 'Enter')
    expect(node.name).toBe('Committed')
  })

  it('preserves textarea newlines, commits Ctrl/Cmd+Enter and cancels Escape', async () => {
    const store = ctx.store()
    const node = store.element.add('text')
    const page = store.page.active
    if (!node || !page) {
      throw new Error('Missing text element or page')
    }
    const wrapper = await mountScope(ElementRenderer, {
      index: 0,
      node,
      page,
      pxPerMm: 4,
    })
    const originalText = node.props.text
    store.selection.setEditingId(node.id)
    await nextTick()
    await nextTick()
    const input = wrapper.find('textarea')
    await input.setValue('Draft')
    expect(pressKey(input.element, 'Enter').defaultPrevented).toBe(false)
    pressKey(input.element, 'Escape')
    expect(node.props.text).toBe(originalText)
    expect(store.selection.editingId).toBeNull()

    for (const modifier of ['ctrlKey', 'metaKey']) {
      await nextTick()
      store.selection.setEditingId(node.id)
      await nextTick()
      await nextTick()
      const reopened = wrapper.find('textarea')
      await reopened.setValue(modifier)
      pressKey(reopened.element, 'Enter', { [modifier]: true })
      expect(node.props.text).toBe(modifier)
      expect(store.selection.editingId).toBeNull()
    }
  })
})
