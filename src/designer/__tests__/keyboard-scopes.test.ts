import type { Component } from 'vue'

import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'

import { ZIndexKey } from '@/composables/use-z-index'
// @vitest-environment jsdom
import { registerBuiltinElements } from '@/elements'

import { installBuiltinCommands } from '../commands/builtins'
import { installDomainCommands } from '../commands/domain-commands'
import { useCommandShortcuts } from '../commands/use-command-shortcuts'
import MenuBar from '../components/bars/menu-bar.vue'
import ElementDialog from '../components/dialogs/element-dialog.vue'
import LayersPanel from '../components/panels/layers-panel.vue'
import CanvasStage from '../components/stage/canvas-stage.vue'
import ElementRenderer from '../components/stage/element-renderer.vue'
import ContextMenu from '../components/ui/context-menu.vue'
import { getEditorContext } from '../context/editor-context'
import { tdesignFormsPlugin } from '../plugins/tdesign-forms'

registerBuiltinElements()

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
  it('rolls back a focused rotation edit on Escape without adding history', async () => {
    disposers.push(installBuiltinCommands(ctx))
    const disposeForms = tdesignFormsPlugin.setup(ctx)
    if (disposeForms) {
      disposers.push(disposeForms)
    }
    const store = ctx.store()
    const node = store.element.add('rect')
    if (!node) {
      throw new Error('Missing rectangle')
    }
    store.selection.set([node.id])
    store.ui.openDialog('element')
    await mountScope(ElementDialog)
    await flushPromises()
    const input = document.querySelector<HTMLInputElement>(
      '[data-inspector-key="rotation"] input',
    )
    if (!input) {
      throw new Error('Missing rotation input')
    }
    input.focus()
    input.value = '5'
    input.dispatchEvent(new Event('input', { bubbles: true }))
    await nextTick()
    expect(store.element.get(node.id)?.rotation).toBe(5)
    pressKey(input, 'Escape')
    await flushPromises()
    expect(store.ui.activeDialog.name).toBeNull()
    expect(store.element.get(node.id)?.rotation).toBe(0)
    pressKey(document.body, 'z', { ctrlKey: true })
    await nextTick()
    expect(store.element.get(node.id)).toBeUndefined()
    store.history.redo()
    expect(store.element.get(node.id)?.rotation).toBe(0)
    store.history.undo()
    expect(store.element.get(node.id)).toBeUndefined()
  })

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

  it('preserves rich text newlines, commits Ctrl/Cmd+Enter and cancels Escape', async () => {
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
    const originalText = (node.props.content as undefined | { value: string })
      ?.value
    store.selection.setEditingId(node.id)
    await nextTick()
    await nextTick()
    const input = wrapper.get('.variable-text__editor')
    input.element.textContent = 'Draft'
    await input.trigger('input')
    const range = document.createRange()
    range.selectNodeContents(input.element)
    range.collapse(false)
    document.getSelection()?.removeAllRanges()
    document.getSelection()?.addRange(range)
    expect(pressKey(input.element, 'Enter').defaultPrevented).toBe(true)
    expect(input.element.textContent).toBe('Draft\n')
    pressKey(input.element, 'Escape')
    expect((node.props.content as undefined | { value: string })?.value).toBe(
      originalText,
    )
    expect(store.selection.editingId).toBeNull()

    for (const modifier of ['ctrlKey', 'metaKey']) {
      await nextTick()
      store.selection.setEditingId(node.id)
      await nextTick()
      await nextTick()
      const reopened = wrapper.get('.variable-text__editor')
      reopened.element.textContent = modifier
      await reopened.trigger('input')
      pressKey(reopened.element, 'Enter', { [modifier]: true })
      expect((node.props.content as undefined | { value: string })?.value).toBe(
        modifier,
      )
      expect(store.selection.editingId).toBeNull()
    }
  })

  it('uses atomic variables on double click and keeps formatter edits in one undo step', async () => {
    const store = ctx.store()
    const node = store.element.add('text')
    const page = store.page.active
    if (!node || !page) {
      throw new Error('Missing text element or page')
    }
    const originalText = 'Page {{ $document.pageNumber }}'
    store.element.updateProps(node.id, {
      content: { format: 'plain', value: originalText },
    })
    store.history.reset()
    const wrapper = await mountScope(ElementRenderer, {
      index: 0,
      node,
      page,
      pxPerMm: 4,
    })
    await wrapper.get('[data-element-id]').trigger('dblclick')
    await nextTick()
    const chip = wrapper.get('.variable-text__chip')
    expect(chip.attributes('contenteditable')).toBe('false')
    expect(chip.text()).toBe('当前页码')
    await chip.trigger('click')
    await wrapper.get('.variable-text__editor').trigger('blur')
    await nextTick()
    expect(store.selection.editingId).toBe(node.id)
    wrapper
      .getComponent({ name: 'VariableFormatterEditor' })
      .vm.$emit('update:variable', {
        args: ['2'],
        formatter: 'number',
        path: '$document.pageNumber',
      })
    await nextTick()
    expect((node.props.content as undefined | { value: string })?.value).toBe(
      originalText,
    )
    pressKey(wrapper.get('.variable-text__editor').element, 'Enter', {
      ctrlKey: true,
    })
    expect((node.props.content as undefined | { value: string })?.value).toBe(
      'Page {{ $document.pageNumber | number:2 }}',
    )
    store.history.undo()
    expect(
      (
        store.element.get(node.id)?.props.content as
          undefined | { value: string }
      )?.value,
    ).toBe(originalText)
  })
})
