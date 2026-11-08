// @vitest-environment jsdom
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { h, nextTick } from 'vue'

import { ErrorBoundary } from '@/components/error-fallback'
import { ZIndexKey } from '@/composables/use-z-index'

import { installBuiltinCommands } from '../commands/builtins'
import { commandMenuItems, toMenuItems } from '../commands/menu-adapter'
import MenuBar from '../components/bars/menu-bar.vue'
import LayersPanel from '../components/panels/layers-panel.vue'
import ContextMenu from '../components/ui/context-menu.vue'
import { ICON_COMPONENTS } from '../components/ui/icons'
import { getEditorContext } from '../context/editor-context'

const ctx = getEditorContext()
const disposers: (() => void)[] = []
let pinia: ReturnType<typeof createPinia>

beforeEach(() => {
  localStorage.clear()
  pinia = createPinia()
  setActivePinia(pinia)
  ctx.store().document.create()
  disposers.push(installBuiltinCommands(ctx))
})

afterEach(() => {
  for (const dispose of disposers.splice(0).reverse()) {
    dispose()
  }
  disposePinia(pinia)
  document.body.replaceChildren()
  vi.restoreAllMocks()
})

describe('file menu and layer renaming regressions', () => {
  it('provides registered icons for all builtin menu entries', () => {
    const commands = ctx.commands.list().filter((command) => {
      return (
        command.group !== undefined ||
        command.id.startsWith('canvas.background.')
      )
    })
    for (const command of commands) {
      for (const item of toMenuItems(command, () => {})) {
        if (item.type === 'item') {
          expect(item.icon, command.id).toBeTruthy()
          expect(ICON_COMPONENTS[item.icon ?? ''], command.id).toBeDefined()
        }
      }
    }
  })

  it('renders the select-all icon in both menu surfaces', async () => {
    const items = commandMenuItems(ctx.commands, ['edit.selectAll'], () => {})
    const menu = mount(MenuBar, {
      global: { provide: { [ZIndexKey]: ctx.zIndex } },
      props: { menus: [{ icon: 'rename', items, label: '编辑' }] },
    })
    const contextMenu = mount(ContextMenu, {
      global: { provide: { [ZIndexKey]: ctx.zIndex } },
    })
    disposers.push(
      () => menu.unmount(),
      () => contextMenu.unmount(),
    )
    expect(menu.find('button svg').exists()).toBe(true)
    await menu.get('button').trigger('click')
    expect(menu.findAll('button')).toHaveLength(2)
    expect(menu.findAll('button')[1].find('svg').exists()).toBe(true)
    ctx.store().ui.openContextMenu(10, 10, items)
    await nextTick()
    expect(document.body.querySelector('button svg')).not.toBeNull()
    expect(document.body.textContent).toContain('全选')
  })

  it('renders a fallback icon for extension menus without icon metadata', async () => {
    const items = commandMenuItems(ctx.commands, ['edit.selectAll'], () => {})
    if (items[0]?.type === 'item') {
      delete items[0].icon
    }
    const wrapper = mount(ContextMenu, {
      global: { provide: { [ZIndexKey]: ctx.zIndex } },
    })
    disposers.push(() => wrapper.unmount())
    ctx.store().ui.openContextMenu(10, 10, items)
    await nextTick()
    expect(document.body.querySelector('button svg')).not.toBeNull()
  })

  it('only exposes the document page setup in the page menu', () => {
    const pageSetup = ctx.commands.get('file.pageSetup')
    expect(pageSetup).toBeDefined()
    expect(
      ctx.commands.byGroup('page').filter((command) => {
        return command.title === pageSetup?.title
      }),
    ).toEqual([pageSetup])
    expect(ctx.commands.has('template.pageSetup')).toBe(true)
  })

  it.each(['doubleClick', 'command'] as const)(
    'focuses renaming started by %s and commits on blur',
    async (trigger) => {
      const store = ctx.store()
      const node = store.element.add('text')
      if (!node) {
        throw new Error('Missing text element')
      }
      const originalName = node.name
      store.selection.set([node.id])
      store.history.reset()
      const capture = vi.spyOn(ctx.errors, 'capture')
      const wrapper = mount(ErrorBoundary, {
        attachTo: document.body,
        global: {
          provide: { [ZIndexKey]: ctx.zIndex },
          stubs: { Icon: true },
        },
        props: { runtime: ctx.errors },
        slots: {
          default: () => h(LayersPanel),
          fallback: () => h('div', 'Panel failed'),
        },
      })
      disposers.push(() => wrapper.unmount())

      if (trigger === 'doubleClick') {
        await wrapper.get('[draggable="true"]').trigger('dblclick')
      } else {
        await ctx.commands.execute('element.rename')
      }
      await nextTick()

      const input = wrapper.get('input[type="text"]')
      expect(document.activeElement).toBe(input.element)
      const select = vi.spyOn(store.selection, 'set')
      await input.trigger('click')
      await input.setValue('Renamed layer')
      await input.trigger('click', { ctrlKey: true })
      await flushPromises()
      expect(capture).not.toHaveBeenCalled()
      expect(select).not.toHaveBeenCalled()
      expect(store.selection.renamingId).toBe(node.id)
      expect(store.history.canUndo).toBe(false)
      const outsideButton = document.createElement('button')
      document.body.append(outsideButton)
      outsideButton.focus()
      await nextTick()

      expect(node.name).toBe('Renamed layer')
      expect(store.selection.renamingId).toBeNull()
      expect(wrapper.find('input[type="text"]').exists()).toBe(false)
      expect(capture).not.toHaveBeenCalled()
      store.history.undo()
      expect(store.element.get(node.id)?.name).toBe(originalName)
    },
  )
})
