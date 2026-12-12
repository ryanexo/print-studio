import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, h, nextTick } from 'vue'

import { ErrorBoundary } from '../../components/error-fallback'
import { ZIndexKey } from '../../composables/use-z-index'
// @vitest-environment jsdom
import { registerBuiltinElements } from '../../elements'
import { i18n, trans } from '../../locales/runtime'
import { installBuiltinCommands } from '../commands/builtins'
import {
  buildCommandMenuItems,
  commandMenuItems,
  toMenuItems,
} from '../commands/menu-adapter'
import MenuBar from '../components/bars/menu-bar.vue'
import FieldColor from '../components/fields/field-color.vue'
import LayersPanel from '../components/panels/layers-panel.vue'
import PagesPanel from '../components/panels/pages-panel.vue'
import TemplateEditingBanner from '../components/stage/template-editing-banner.vue'
import ContextMenu from '../components/ui/context-menu.vue'
import { ICON_COMPONENTS } from '../components/ui/icons'
import { getEditorContext } from '../context/editor-context'

registerBuiltinElements()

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
  it('enables template detachment only for the targeted page with a template', () => {
    const store = ctx.store()
    const first = store.page.active
    const second = store.page.add(first.width, first.height)
    if (!second) {
      throw new Error('Missing second page')
    }
    const template = store.template.create()
    store.template.applyToPages([first.id], template.id)
    store.template.detach(second.id)
    const command = ctx.commands.get('page.detachTemplate')
    expect(command?.enabled?.(first.id)).toBe(true)
    expect(command?.enabled?.(second.id)).toBe(false)
    store.template.detach(first.id)
    expect(command?.enabled?.(first.id)).toBe(false)
    store.history.undo()
    expect(command?.enabled?.(first.id)).toBe(true)
  })

  it('commits continuous template color edits once and makes background reset undoable', async () => {
    const store = ctx.store()
    const template = store.template.create()
    store.template.update(template.id, { background: '#123456' })
    store.template.enterEdit(template.id)
    store.history.reset()
    const wrapper = mount(TemplateEditingBanner)
    disposers.push(() => wrapper.unmount())
    const field = wrapper.getComponent(FieldColor)

    field.vm.$emit('update:modelValue', '#ff0000')
    field.vm.$emit('update:modelValue', '#00ff00')
    await nextTick()
    expect(store.template.editingTemplate?.background).toBe('#00ff00')
    expect(store.history.canUndo).toBe(false)
    field.vm.$emit('commit')
    store.history.undo()
    expect(store.template.get(template.id)?.background).toBe('#123456')
    expect(store.history.canUndo).toBe(false)
    store.history.redo()
    store.template.enterEdit(template.id)
    await nextTick()
    expect(field.props('modelValue')).toBe('#00ff00')

    await field.get('button[aria-label="重置颜色"]').trigger('click')
    expect(store.template.editingTemplate?.background).toBeUndefined()
    store.history.undo()
    expect(store.template.get(template.id)?.background).toBe('#00ff00')
  })

  it('selects themes from the top-right control using the registered commands', async () => {
    const wrapper = mount(
      {
        setup() {
          const menus = computed(() => {
            return [
              {
                items: buildCommandMenuItems(
                  ctx.commands.byGroup('view'),
                  (id) => {
                    void ctx.commands.dispatch(id)
                  },
                ),
                label: 'View',
              },
            ]
          })

          return () => h(MenuBar, { menus: menus.value })
        },
      },
      {
        attachTo: document.body,
        global: { provide: { [ZIndexKey]: ctx.zIndex } },
      },
    )
    disposers.push(() => wrapper.unmount())
    expect(
      ctx.commands.byGroup('view').some((command) => {
        return command.id.startsWith('view.theme.')
      }),
    ).toBe(false)
    for (const mode of ['light', 'dark', 'system', 'light']) {
      await wrapper.get('[aria-haspopup="menu"]').trigger('click')
      expect(wrapper.findAll('[role="menuitemradio"]')).toHaveLength(3)
      expect(
        wrapper.findAll('[role="menuitemradio"][aria-checked="true"]'),
      ).toHaveLength(1)
      await wrapper
        .get('[data-command="view.theme.' + mode + '"]')
        .trigger('click')
      await flushPromises()
      expect(ctx.store().ui.themeMode).toBe(mode)
      expect(wrapper.find('[role="menu"]').exists()).toBe(false)
    }
    await wrapper.get('[aria-haspopup="menu"]').trigger('click')
    document.body.click()
    await nextTick()
    expect(wrapper.find('[role="menu"]').exists()).toBe(false)
  })

  it('closes menus on blank menu bar areas and outside clicks even when propagation is stopped', async () => {
    const action = vi.fn()
    const wrapper = mount(MenuBar, {
      attachTo: document.body,
      global: { provide: { [ZIndexKey]: ctx.zIndex } },
      props: {
        menus: [
          {
            items: [{ action, label: 'Action', type: 'item' }],
            label: 'First',
          },
          { items: [], label: 'Second' },
        ],
      },
    })
    disposers.push(() => wrapper.unmount())
    const trigger = wrapper.get('button')
    const secondTrigger = wrapper.findAll('button')[1]
    await trigger.trigger('click')
    expect(wrapper.find('.fixed').exists()).toBe(true)
    await wrapper.get('.fixed').trigger('click')
    expect(wrapper.find('.fixed').exists()).toBe(true)
    const playbackControl = document.createElement('div')
    playbackControl.dataset.menuKeepOpen = ''
    const playbackButton = document.createElement('button')
    playbackControl.append(playbackButton)
    document.body.append(playbackControl)
    playbackButton.click()
    await nextTick()
    expect(wrapper.find('.fixed').exists()).toBe(true)
    playbackControl.remove()
    await trigger.trigger('click')
    expect(wrapper.find('.fixed').exists()).toBe(false)

    for (const target of [
      wrapper.element,
      ...wrapper.findAll('span').map((span) => span.element),
      document.body,
    ]) {
      await trigger.trigger('click')
      target.addEventListener(
        'click',
        (event: Event) => event.stopPropagation(),
        {
          once: true,
        },
      )
      target.dispatchEvent(new MouseEvent('click', { bubbles: true }))
      await nextTick()
      expect(wrapper.find('.fixed').exists()).toBe(false)
    }

    await trigger.trigger('click')
    await wrapper.get('.fixed button').trigger('click')
    expect(action).toHaveBeenCalledOnce()
    expect(wrapper.find('.fixed').exists()).toBe(false)
    await trigger.trigger('click')
    await secondTrigger.trigger('mouseenter')
    expect(wrapper.find('.fixed').exists()).toBe(true)
    expect(wrapper.find('.fixed button').exists()).toBe(false)
  })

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
    expect(
      menu.get('[data-command="edit.selectAll"]').find('svg').exists(),
    ).toBe(true)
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

  it('targets the right-clicked page without changing the active page', async () => {
    const store = ctx.store()
    const firstPage = store.page.active
    const secondPage = store.page.add(firstPage.width, firstPage.height)
    store.page.setActive(firstPage.id)
    const wrapper = mount(PagesPanel)
    disposers.push(() => wrapper.unmount())
    const row = wrapper.findAll('.group').find((item) => {
      return item.text().includes(secondPage.name)
    })
    if (!row) {
      throw new Error('Missing page row')
    }
    await row.trigger('contextmenu', { clientX: 42, clientY: 64 })

    expect(store.page.activeId).toBe(firstPage.id)
    expect(store.ui.contextMenu).toMatchObject({ open: true, x: 42, y: 64 })
    const setup = store.ui.contextMenu.items[0]
    expect(setup?.type).toBe('item')
    if (setup?.type === 'item') {
      setup.action()
    }
    await flushPromises()
    expect(store.ui.activeDialog.pageId).toBe(secondPage.id)

    const dispatch = vi.spyOn(ctx.commands, 'dispatch')
    const copy = store.ui.contextMenu.items[2]
    if (copy?.type === 'item') {
      copy.action()
    }
    expect(dispatch).toHaveBeenCalledWith('page.copy', secondPage.id)
  })

  it('updates template command menu labels when the locale changes', () => {
    const originalLocale = i18n.global.locale.value
    const testLocale = 'template-menu-test'
    i18n.global.setLocaleMessage(testLocale, {
      designer: {
        pagesPanel: {
          applyRangeTitle: 'Apply range',
          editTemplateTitle: 'Edit template',
          removeTemplateTitle: 'Remove template',
        },
      },
    })
    disposers.push(() => {
      i18n.global.locale.value = originalLocale
      i18n.global.setLocaleMessage(testLocale, {})
    })
    const items = computed(() => {
      return commandMenuItems(
        ctx.commands,
        ['template.enterEdit', 'template.applyRange', 'template.remove'],
        () => {},
      )
    })
    expect(items.value[0]).toMatchObject({
      label: trans('designer.pagesPanel.editTemplateTitle'),
    })

    i18n.global.locale.value = testLocale

    expect(
      items.value.map((item) => {
        return item.type === 'item' ? item.label : ''
      }),
    ).toEqual(['Edit template', 'Apply range', 'Remove template'])
  })

  it('shows template creation actions only on the templates tab', async () => {
    const store = ctx.store()
    const wrapper = mount(PagesPanel)
    disposers.push(() => wrapper.unmount())
    const templatesTab = wrapper.get('[data-pages-tab="templates"]')
    const panelId = templatesTab.attributes('aria-controls')
    const templatesPanel = wrapper.get<HTMLElement>(`[id="${panelId}"]`)
    const empty = templatesPanel.get('[data-tutorial="new-template"]')
    const fromPage = templatesPanel.get(
      `button[aria-label="${trans('designer.pagesPanel.addTemplateFromPageTitle')}"]`,
    )

    expect(templatesTab.attributes('aria-selected')).toBe('false')
    expect(templatesPanel.element.style.display).toBe('none')
    await templatesTab.trigger('click')
    expect(templatesTab.attributes('aria-selected')).toBe('true')
    expect(templatesPanel.element.style.display).toBe('')

    const initialTemplates = store.template.list.length
    await fromPage.trigger('click')
    expect(store.template.list).toHaveLength(initialTemplates + 1)
    await empty.trigger('click')
    expect(store.template.list).toHaveLength(initialTemplates + 2)
  })

  it('opens both page menus without allowing the last page to be deleted', async () => {
    const wrapper = mount(PagesPanel)
    disposers.push(() => wrapper.unmount())
    const row = wrapper.get('[data-page-row]')
    const ui = ctx.store().ui
    await row.trigger('contextmenu', { clientX: 24, clientY: 48 })
    expect(ui.contextMenu).toMatchObject({ x: 24, y: 48 })
    const removal = ui.contextMenu.items.at(-1)
    expect(removal).toMatchObject({
      danger: true,
      disabled: true,
      icon: 'trash',
      type: 'item',
    })
    ui.closeContextMenu()
    const button = row.get('button[aria-haspopup="menu"]')
    vi.spyOn(button.element, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(120, 240, 28, 28),
    )
    await button.trigger('click', { detail: 0 })
    expect(ui.contextMenu).toMatchObject({ x: 120, y: 268 })
    expect(ui.contextMenu.items.at(-1)).toMatchObject({ disabled: true })
  })

  it('keeps template removal behind confirmation and omits it for builtin templates', async () => {
    const store = ctx.store()
    const template = store.template.create()
    const wrapper = mount(PagesPanel, {
      global: { stubs: { BaseDialog: true } },
    })
    disposers.push(() => wrapper.unmount())
    await wrapper.get('[data-pages-tab="templates"]').trigger('click')
    const builtin = store.template.list.find((item) => item.builtin)
    if (!builtin) {
      throw new Error('Missing builtin template')
    }
    await wrapper
      .get(`[data-template-id="${builtin.id}"]`)
      .trigger('contextmenu')
    expect(store.ui.contextMenu.items).toHaveLength(2)

    const row = wrapper.get(`[data-template-id="${template.id}"]`)
    await row.trigger('contextmenu')
    expect(
      store.ui.contextMenu.items.map((item) => {
        return item.type === 'item' ? item.label : ''
      }),
    ).toEqual([
      trans('designer.pagesPanel.editTemplateTitle'),
      trans('designer.pagesPanel.applyRangeTitle'),
      trans('designer.pagesPanel.removeTemplateTitle'),
    ])
    const removal = store.ui.contextMenu.items.at(-1)
    expect(removal).toMatchObject({ danger: true, icon: 'trash' })
    if (removal?.type === 'item') {
      removal.action()
    }
    await nextTick()
    expect(store.template.list.some((item) => item.id === template.id)).toBe(
      true,
    )
    const dialog = wrapper.getComponent({ name: 'BaseDialog' })
    dialog.vm.$emit('cancel')
    await nextTick()
    expect(store.template.list.some((item) => item.id === template.id)).toBe(
      true,
    )

    if (removal?.type === 'item') {
      removal.action()
    }
    await nextTick()
    wrapper.getComponent({ name: 'BaseDialog' }).vm.$emit('confirm')
    expect(store.template.list.some((item) => item.id === template.id)).toBe(
      false,
    )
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
        await wrapper
          .get('[data-component="layer-row__name"]')
          .trigger('dblclick')
      } else {
        await ctx.commands.execute('element.rename')
      }
      await nextTick()

      const input = wrapper.get(
        '[data-component="layer-row"] input[type="text"]',
      )
      expect(document.activeElement).toBe(input.element)
      const select = vi.spyOn(store.selection, 'setTargets')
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
      expect(
        wrapper
          .find('[data-component="layer-row"] input[type="text"]')
          .exists(),
      ).toBe(false)
      expect(capture).not.toHaveBeenCalled()
      store.history.undo()
      expect(store.element.get(node.id)?.name).toBe(originalName)
    },
  )
})
