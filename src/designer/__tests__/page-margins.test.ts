// @vitest-environment jsdom
import type { VueWrapper } from '@vue/test-utils'

import { mount } from '@vue/test-utils'
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'

import { ButtonGroup } from '@/components/button-group'
import { createElement } from '@/core/document-model'
import { registerBuiltinElements } from '@/elements'

import { installBuiltinCommands } from '../commands/builtins'
import PageDialog from '../components/dialogs/page-dialog.vue'
import DesignerForm from '../components/forms/designer-form.vue'
import PageView from '../components/stage/page-view.vue'
import { getEditorContext } from '../context/editor-context'
import { bindStoreEvents } from '../events/store-event-bindings'
import { tdesignFormsPlugin } from '../plugins/tdesign-forms'

const ctx = getEditorContext()
const margins = { bottom: 15, left: 10, right: 20, top: 25 }
const wrappers: VueWrapper[] = []
const disposers: (() => void)[] = []
const dialogStub = defineComponent({
  props: { visible: Boolean },
  setup(props, { slots }) {
    return () => {
      return props.visible
        ? h('section', [slots.default?.(), slots.footer?.()])
        : null
    }
  },
})
let pinia: ReturnType<typeof createPinia>

beforeEach(() => {
  localStorage.clear()
  pinia = createPinia()
  setActivePinia(pinia)
  registerBuiltinElements()
  ctx.store().document.create()
  ctx.store().history.reset()
  disposers.push(installBuiltinCommands(ctx))
  disposers.push(bindStoreEvents(ctx.store(), ctx.events))
  const disposeForms = tdesignFormsPlugin.setup(ctx)
  if (disposeForms) {
    disposers.push(disposeForms)
  }
})

afterEach(() => {
  wrappers.splice(0).forEach((wrapper) => wrapper.unmount())
  disposers
    .splice(0)
    .reverse()
    .forEach((dispose) => dispose())
  disposePinia(pinia)
  vi.restoreAllMocks()
})

function mountDialog(): VueWrapper {
  const wrapper = mount(PageDialog, {
    global: { stubs: { BaseDialog: dialogStub } },
  })
  wrappers.push(wrapper)
  return wrapper
}

describe('page margin editing', () => {
  it('copies margins independently, preserves geometry and supports undo, redo and reload', () => {
    const store = ctx.store()
    const page = store.page.active
    const node = createElement('rect', { x: 1, y: 2 })
    page.elements = [node]
    store.history.commit()
    store.scope.updatePage(page.id, { margins })
    expect(node).toMatchObject({ x: 1, y: 2 })
    expect(page.margins).not.toBe(margins)
    store.page.copy(page.id)
    expect(store.page.active.margins).toEqual(margins)
    expect(store.page.active.margins).not.toBe(page.margins)
    store.history.undo()
    expect(store.page.list).toHaveLength(1)
    store.history.undo()
    expect(store.page.active.margins).toBeUndefined()
    store.history.redo()
    expect(store.page.active.margins).toEqual(margins)
    store.document.loadJson(JSON.stringify(store.document.data))
    expect(store.page.active.margins).toEqual(margins)
  })

  it('rejects invalid updates and template sizes atomically', () => {
    const store = ctx.store()
    const page = store.page.active
    store.page.update(page.id, { margins })
    const original = JSON.stringify(store.document.data)
    expect(() => store.page.update(page.id, { width: 30 })).toThrow()
    expect(JSON.stringify(store.document.data)).toBe(original)
    const template = store.template.create()
    template.page.width = 30
    expect(() => store.template.applyToPages([page.id], template.id)).toThrow()
    expect(page.templateId).not.toBe(template.id)
    template.page.width = 210
    store.template.applyToPages([page.id], template.id)
    store.template.enterEdit(template.id)
    expect(() =>
      store.scope.updatePage(template.page.id, { width: 30 }),
    ).toThrow()
    expect(template.page.width).toBe(210)
    expect(page.width).toBe(210)
    expect(page.margins).toEqual(margins)
  })

  it('saves the page dialog through actions, emits events and keeps invalid forms open', async () => {
    const store = ctx.store()
    const page = store.page.active
    store.ui.openDialog('page', page.id)
    const wrapper = mountDialog()
    const form = wrapper.getComponent(DesignerForm)
    const onEvent = vi.fn()
    disposers.push(ctx.events.on('*', onEvent))
    const values = {
      ...form.props('modelValue'),
      marginBottom: 15,
      marginLeft: 10,
      marginRight: 20,
      marginTop: 25,
    }
    form.vm.$emit('update:modelValue', { ...values, marginLeft: 210 })
    await nextTick()
    wrapper.getComponent(ButtonGroup).vm.$emit('click', { id: 'apply' })
    await nextTick()
    expect(store.ui.activeDialog.name).toBe('page')
    expect(page.margins).toBeUndefined()
    expect(store.ui.toasts.at(-1)?.kind).toBe('error')
    form.vm.$emit('update:modelValue', values)
    await nextTick()
    wrapper.getComponent(ButtonGroup).vm.$emit('click', { id: 'apply' })
    await nextTick()
    expect(page.margins).toEqual(margins)
    expect(store.ui.activeDialog.name).toBeNull()
    expect(onEvent).toHaveBeenCalledWith('page:updated', {
      pageId: page.id,
      patch: expect.objectContaining({ margins }),
    })
    expect(onEvent).toHaveBeenCalledWith(
      'action:scope.updatePage',
      expect.anything(),
    )
    expect(
      onEvent.mock.calls.filter(([name]) => name === 'history:pushed'),
    ).toHaveLength(1)
  })

  it('shows the scaled content boundary and toggles visibility without changing layout settings', async () => {
    const store = ctx.store()
    store.page.update(store.page.activeId, { margins })
    const wrapper = mount(PageView, {
      global: {
        stubs: {
          ElementRenderer: true,
          GuidesLayer: true,
          RepeatOverlay: true,
          SelectionOverlay: true,
        },
      },
      props: { offsetX: 0, offsetY: 0, page: store.page.active, pxPerMm: 2 },
    })
    wrappers.push(wrapper)
    const boundary = wrapper.get('.page-view__margins').element as HTMLElement
    expect(boundary.style.left).toBe('20px')
    expect(boundary.style.top).toBe('50px')
    expect(boundary.style.width).toBe('360px')
    expect(boundary.style.height).toBe('514px')
    const onEvent = vi.fn()
    disposers.push(ctx.events.on('*', onEvent))
    await ctx.commands.execute('view.toggleMargins')
    await nextTick()
    expect(wrapper.find('.page-view__margins').exists()).toBe(false)
    expect(store.view.settings.snapToMargins).toBe(true)
    expect(store.page.active.margins).toEqual(margins)
    expect(onEvent).toHaveBeenCalledWith('settings:changed', {
      settings: expect.objectContaining({
        showMargins: false,
        snapToMargins: true,
      }),
    })
    expect(onEvent).toHaveBeenCalledWith('command:after', {
      args: [],
      id: 'view.toggleMargins',
    })
  })
})
