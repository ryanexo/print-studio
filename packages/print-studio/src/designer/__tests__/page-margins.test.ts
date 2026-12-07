// @vitest-environment jsdom
import type { VueWrapper } from '@vue/test-utils'

import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'

import { ButtonGroup } from '../../components/button-group'
import {
  BLANK_TEMPLATE_ID,
  createElement,
  NO_TEMPLATE_ID,
} from '../../core/document-model'
import { registerBuiltinElements } from '../../elements'
import { trans } from '../../locales/runtime'
import { installBuiltinCommands } from '../commands/builtins'
import DialogSessionHost from '../components/dialogs/dialog-session-host.vue'
import PageDialog from '../components/dialogs/page-dialog.vue'
import DesignerForm from '../components/forms/designer-form.vue'
import ValidatedNumberField from '../components/forms/validated-number-field.vue'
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
  ctx.store().template.applyToPages([ctx.store().page.activeId], NO_TEMPLATE_ID)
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
  const wrapper = mount(DialogSessionHost, {
    global: { stubs: { BaseDialog: dialogStub } },
    props: { name: 'page' },
    slots: {
      default: ({ session }) => h(PageDialog, { session }),
    },
  })
  wrappers.push(wrapper)
  return wrapper
}

describe('page margin editing', () => {
  it('restores margins that leave no printable area when the input blurs', async () => {
    const store = ctx.store()
    const page = store.page.active
    store.page.update(page.id, { height: 120, margins, width: 100 })
    store.ui.openDialog('page', page.id)
    const wrapper = mountDialog()
    await nextTick()

    for (const [label, limit, original] of [
      [trans('designer.pageDialog.marginLeftLabel'), 80, 10],
      [trans('designer.pageDialog.marginBottomLabel'), 95, 15],
    ] as const) {
      const field = wrapper
        .findAllComponents(ValidatedNumberField)
        .find((candidate) => {
          return candidate.props('exclusiveMax') === limit
        })
      expect(field?.props('modelValue'), label).toBe(original)
      if (!field) {
        throw new Error(`Missing margin field: ${label}`)
      }
      await field.get('input').setValue(String(limit))
      await field.get('input').trigger('blur')
      await flushPromises()
      expect(field.get('input').element.value).toBe(String(original))
      expect(field.get('[role="alert"]').text()).toContain(`小于 ${limit}`)
    }
  })

  it('renders translucent page and inherited template backgrounds on white paper', async () => {
    const store = ctx.store()
    store.page.update(store.page.activeId, {
      background: 'rgba(255, 5, 5, 0.31)',
    })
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
    const surface = wrapper.get('[data-test-part="page-surface"]')
      .element as HTMLElement
    expect(surface.style.background).toBe('rgb(255, 178, 178)')
    expect(store.page.active.background).toBe('rgba(255, 5, 5, 0.31)')

    const template = store.template.create()
    store.template.update(template.id, { background: 'rgba(0, 0, 255, 0.5)' })
    store.template.applyToPages([store.page.activeId], template.id)
    await nextTick()
    expect(surface.style.background).toBe('rgb(128, 128, 255)')

    store.template.enterEdit(template.id)
    await wrapper.setProps({ page: template.page })
    expect(surface.style.background).toBe('rgb(128, 128, 255)')
  })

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
    template.page.margins = margins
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

  it('inherits template margins live and prevents page actions from overriding layout', () => {
    const store = ctx.store()
    const page = store.page.active
    const template = store.template.create()
    store.template.enterEdit(template.id)
    store.scope.updatePage(template.page.id, { margins })
    store.template.exitEdit()
    store.template.applyToPages([page.id], template.id)
    expect(page.margins).toEqual(margins)
    expect(page.margins).not.toBe(template.page.margins)
    store.page.update(page.id, {
      height: 10,
      margins: { ...margins, left: 1000 },
      name: 'Renamed',
      width: 10,
    })
    expect(page).toMatchObject({
      height: 297,
      margins,
      name: 'Renamed',
      width: 210,
    })
    store.template.enterEdit(template.id)
    store.scope.updatePage(template.page.id, {
      margins: { ...margins, top: 35 },
    })
    expect(page.margins?.top).toBe(35)
    store.history.undo()
    expect(store.page.active.margins).toEqual(margins)
    store.history.redo()
    expect(store.page.active.margins?.top).toBe(35)
    store.document.loadJson(JSON.stringify(store.document.data))
    expect(store.page.active.margins?.top).toBe(35)
    store.template.detach(page.id)
    store.page.update(page.id, { margins })
    expect(store.page.active.margins).toEqual(margins)
  })

  it('uses template backgrounds for applied pages and preserves independent backgrounds on detach', () => {
    const store = ctx.store()
    const page = store.page.active
    store.page.update(page.id, { background: '#123456' })
    const template = store.template.create()
    store.template.applyToPages([page.id], template.id)
    expect(store.template.effectiveBackground(page)).toBe('#ffffff')
    store.page.update(page.id, { background: '#abcdef' })
    expect(page.background).toBe('#123456')
    store.template.update(template.id, { background: '#abcdef' })
    expect(store.template.effectiveBackground(page)).toBe('#abcdef')
    store.template.detach(page.id)
    expect(page.background).toBe('#abcdef')
    store.page.update(page.id, { background: '#654321' })
    expect(store.template.effectiveBackground(page)).toBe('#654321')
  })

  it('supports default and facing template margins and independent margins after removing templates', () => {
    const store = ctx.store()
    const page = store.page.active
    store.template.enterEdit(BLANK_TEMPLATE_ID)
    store.scope.updatePage(BLANK_TEMPLATE_ID, {
      background: '#abcdef',
      margins,
    })
    store.template.exitEdit()
    store.template.applyToPages([page.id], BLANK_TEMPLATE_ID)
    expect(page.margins).toEqual(margins)
    const template = store.template.createFromPage()
    if (!template) {
      throw new Error('Missing template')
    }
    expect(template.background).toBe('#abcdef')
    expect(template.page.margins).toEqual(margins)
    expect(template.page.margins).not.toBe(page.margins)
    store.template.update(template.id, { facingPages: true })
    const templateEvenPage = template.evenPage
    if (!templateEvenPage) {
      throw new Error('Missing even template page')
    }
    expect(templateEvenPage.margins).toEqual(margins)
    store.page.copy(page.id)
    const evenPage = store.page.active
    store.template.applyToPages([page.id, evenPage.id], template.id)
    store.template.enterEdit(template.id)
    store.scope.updatePage(templateEvenPage.id, {
      margins: { ...margins, left: 40 },
    })
    expect(page.margins?.left).toBe(10)
    expect(evenPage.margins?.left).toBe(40)
    store.template.exitEdit()
    store.template.applyToPages([evenPage.id], NO_TEMPLATE_ID)
    store.page.update(evenPage.id, { margins: { ...margins, top: 60 } })
    expect(evenPage.margins?.top).toBe(60)
  })

  it('keeps inherited fields visible and disabled, and opens the correct template settings', async () => {
    const store = ctx.store()
    const page = store.page.active
    const template = store.template.create()
    store.template.update(template.id, { facingPages: true })
    const templateEvenPage = template.evenPage
    if (!templateEvenPage) {
      throw new Error('Missing even template page')
    }
    store.template.enterEdit(template.id)
    store.scope.updatePage(templateEvenPage.id, {
      background: '#abcdef',
      margins: { ...margins, left: 40 },
    })
    store.template.exitEdit()
    store.page.copy(page.id)
    store.template.applyToPages([store.page.activeId], template.id)
    await ctx.commands.execute('file.pageSetup')
    const wrapper = mountDialog()
    const form = wrapper.getComponent(DesignerForm)
    expect(wrapper.text()).toContain(template.name)
    const inheritance = wrapper.get(
      '[data-test-part="page-dialog__inheritance"]',
    )
    expect(inheritance.attributes('data-component')).toBe('designer-field')
    expect(inheritance.get('.t-input__help').text()).toContain(template.name)
    expect(
      inheritance
        .get('[data-component="designer-field__control"] button')
        .text(),
    ).toBe('修改模板设置')
    expect(form.props('modelValue')).toMatchObject({
      background: '#abcdef',
      marginLeft: 40,
    })
    store.template.update(template.id, { background: '#445566' })
    await nextTick()
    expect(form.props('modelValue')).toMatchObject({ background: '#445566' })
    const schema = form.props('schema')
    for (const field of [
      'preset',
      'orientation',
      'width',
      'height',
      'marginTop',
      'marginRight',
      'marginBottom',
      'marginLeft',
      'background',
    ]) {
      expect(
        schema.find((item) => 'field' in item && item.field === field),
      ).toMatchObject({
        props: { disabled: true },
      })
    }
    form.vm.$emit('update:modelValue', {
      ...form.props('modelValue'),
      background: '#123456',
      marginLeft: 999,
    })
    await nextTick()
    wrapper.getComponent(ButtonGroup).vm.$emit('click', { id: 'apply' })
    expect(store.page.active.margins?.left).toBe(40)
    expect(store.page.active.background).toBe('#ffffff')
    await ctx.commands.execute('file.pageSetup')
    await nextTick()
    const originalSession = store.ui.dialogSessionId
    const pageForm = wrapper.getComponent(DesignerForm)
    pageForm.vm.$emit('update:modelValue', {
      ...pageForm.props('modelValue'),
      name: 'Unsaved page name',
    })
    await nextTick()
    const editButton = wrapper
      .findAllComponents({ name: 'TButton' })
      .find((button) => button.text().includes('修改模板设置'))
    expect(editButton).toBeDefined()
    if (!editButton) {
      throw new Error('Missing template settings button')
    }
    await editButton.trigger('click')
    await nextTick()
    expect(store.template.editingPage?.id).toBe(templateEvenPage.id)
    expect(store.ui.activeDialog.pageId).toBe(templateEvenPage.id)
    expect(
      wrapper.find('[data-test-part="page-dialog__inheritance"]').exists(),
    ).toBe(false)
    const templateForm = wrapper.getComponent(DesignerForm)
    expect(templateForm.props('modelValue')).toMatchObject({ marginLeft: 40 })
    const templateSchema = templateForm.props('schema')
    expect(
      templateSchema.some(
        (item) => 'field' in item && item.field === 'templateMode',
      ),
    ).toBe(false)
    expect(
      templateSchema.find(
        (item) => 'field' in item && item.field === 'marginLeft',
      ),
    ).toMatchObject({
      props: { disabled: false },
    })
    templateForm.vm.$emit('update:modelValue', {
      ...templateForm.props('modelValue'),
      marginLeft: 45,
    })
    await nextTick()
    wrapper.getComponent(ButtonGroup).vm.$emit('click', { id: 'apply' })
    expect(template.evenPage?.margins?.left).toBe(45)
    expect(store.page.active.margins?.left).toBe(45)
    expect(store.ui.activeDialog.name).toBeNull()

    await ctx.commands.execute('template.exitEdit')
    await nextTick()
    expect(store.template.editingId).toBeNull()
    expect(store.ui.dialogSessionId).toBe(originalSession)
    expect(store.ui.activeDialog.pageId).toBe(store.page.active.id)
    expect(
      wrapper.getComponent(DesignerForm).props('modelValue'),
    ).toMatchObject({
      marginLeft: 45,
      name: 'Unsaved page name',
    })
  })

  it.each([
    { height: 210, preset: '148x210', width: 148 },
    { height: 170, preset: '', width: 105 },
  ])(
    'switches paper orientation without changing margins ($width × $height)',
    async ({ height, preset, width }) => {
      const store = ctx.store()
      const page = store.page.active
      store.page.update(page.id, { height, margins, width })
      store.history.reset()
      await ctx.commands.execute('file.pageSetup')
      const wrapper = mountDialog()
      const form = wrapper.getComponent(DesignerForm)
      const buttons = wrapper.get('[role="group"][aria-label="方向"]')
      const landscape = buttons.get('button[aria-label="横向"]')
      const portrait = buttons.get('button[aria-label="纵向"]')

      expect(portrait.attributes('aria-pressed')).toBe('true')
      await landscape.trigger('click')
      expect(landscape.attributes('aria-pressed')).toBe('true')
      expect(form.props('modelValue')).toMatchObject({
        height: width,
        preset,
        width: height,
      })
      if (preset) {
        const presetField = form.props('schema').find((item) => {
          return 'field' in item && item.field === 'preset'
        })
        expect(presetField).toMatchObject({
          props: {
            options: expect.arrayContaining([
              { label: `A5（${height} × ${width} mm）`, value: preset },
            ]),
          },
        })
      }
      expect(store.page.active).toMatchObject({ height, margins, width })
      await portrait.trigger('click')
      expect(form.props('modelValue')).toMatchObject({ height, preset, width })
      await landscape.trigger('click')

      wrapper.getComponent(ButtonGroup).vm.$emit('click', { id: 'apply' })
      expect(store.page.active).toMatchObject({
        height: width,
        margins,
        width: height,
      })
      store.history.undo()
      expect(store.page.active).toMatchObject({ height, margins, width })
    },
  )

  it('closes page settings when the target page is removed', async () => {
    const store = ctx.store()
    const target = store.page.add(210, 297, 'Settings target')
    await ctx.commands.execute('file.pageSetup', target.id)
    const wrapper = mountDialog()
    expect(wrapper.findComponent(DesignerForm).exists()).toBe(true)

    store.page.remove(target.id)
    await nextTick()

    expect(store.ui.activeDialog.name).toBeNull()
    expect(wrapper.findComponent(DesignerForm).exists()).toBe(false)
    expect(store.page.list).toHaveLength(1)
  })

  it('lets existing pages stop using a template and edit their own layout', async () => {
    const store = ctx.store()
    const page = store.page.active
    const template = store.template.create()
    store.template.applyToPages([page.id], template.id)
    store.history.reset()
    await ctx.commands.execute('file.pageSetup')
    const wrapper = mountDialog()
    const form = wrapper.getComponent(DesignerForm)
    const templateField = form
      .props('schema')
      .find((item) => 'field' in item && item.field === 'templateMode')
    expect(templateField).toMatchObject({
      props: {
        options: [
          { label: template.name, value: template.id },
          {
            label: trans('designer.pageDialog.noTemplateOption'),
            value: NO_TEMPLATE_ID,
          },
        ],
      },
    })
    expect(form.props('modelValue')).toMatchObject({
      templateMode: template.id,
    })
    form.vm.$emit('update:modelValue', {
      ...form.props('modelValue'),
      templateMode: NO_TEMPLATE_ID,
    })
    await nextTick()
    expect(page.templateId).toBe(template.id)
    expect(
      form
        .props('schema')
        .find((item) => 'field' in item && item.field === 'width'),
    ).toMatchObject({ props: { disabled: false } })
    form.vm.$emit('update:modelValue', {
      ...form.props('modelValue'),
      background: '#123456',
      width: 180,
    })
    await nextTick()
    wrapper.getComponent(ButtonGroup).vm.$emit('click', { id: 'apply' })
    expect(page).toMatchObject({
      background: '#123456',
      templateId: NO_TEMPLATE_ID,
      width: 180,
    })
    expect(template.page.width).not.toBe(180)
    store.history.undo()
    expect(store.page.active.templateId).toBe(template.id)
  })

  it('uses the correct default template side for newly added pages', async () => {
    const store = ctx.store()
    const template = store.template.get(BLANK_TEMPLATE_ID)
    if (!template) {
      throw new Error('Missing default template')
    }
    store.template.update(template.id, { facingPages: true })
    const evenPage = template.evenPage
    if (!evenPage) {
      throw new Error('Missing even template page')
    }
    store.template.enterEdit(template.id)
    store.scope.updatePage(template.page.id, { margins })
    store.scope.updatePage(evenPage.id, { margins: { ...margins, left: 40 } })
    store.template.exitEdit()
    store.ui.openDialog('page')
    const wrapper = mountDialog()
    expect(
      wrapper.getComponent(DesignerForm).props('modelValue'),
    ).toMatchObject({
      marginLeft: 40,
    })
    wrapper.getComponent(ButtonGroup).vm.$emit('click', { id: 'apply' })
    await nextTick()
    expect(store.page.active.margins?.left).toBe(40)
  })

  it('saves the page dialog through actions, emits events and keeps invalid forms open', async () => {
    const store = ctx.store()
    const page = store.page.active
    store.ui.openDialog('page', page.id)
    const wrapper = mountDialog()
    const form = wrapper.getComponent(DesignerForm)
    const onEvent = vi.fn()
    const capture = vi.spyOn(ctx.errors, 'capture')
    const toast = vi.spyOn(store.ui, 'toast')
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
    expect(wrapper.get('[role="alert"]').text()).toBe(
      trans('core.pageLayout.emptyContent'),
    )
    expect(toast).not.toHaveBeenCalled()
    expect(capture).not.toHaveBeenCalled()
    form.vm.$emit('update:modelValue', values)
    await nextTick()
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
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
    const boundary = wrapper.get('[data-test-part="page-view__margins"]')
      .element as HTMLElement
    expect(boundary.style.left).toBe('20px')
    expect(boundary.style.top).toBe('50px')
    expect(boundary.style.width).toBe('360px')
    expect(boundary.style.height).toBe('514px')
    const onEvent = vi.fn()
    disposers.push(ctx.events.on('*', onEvent))
    await ctx.commands.execute('view.toggleMargins')
    await nextTick()
    expect(wrapper.find('[data-test-part="page-view__margins"]').exists()).toBe(
      false,
    )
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
