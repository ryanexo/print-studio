// @vitest-environment jsdom
import { mount, shallowMount } from '@vue/test-utils'
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'

import type { InspectorSection } from '../../core/types'
import type { DialogSession } from '../stores/types'

import { createElement } from '../../core/document-model'
import { getPanelInspectorSections } from '../../core/inspector'
import { elementRegistry, registerBuiltinElements } from '../../elements'
import { installDomainCommands } from '../commands/domain-commands'
import DialogSessionHost from '../components/dialogs/dialog-session-host.vue'
import ElementDialog from '../components/dialogs/element-dialog.vue'
import ElementSettingsWorkspace from '../components/dialogs/element-settings-workspace.vue'
import DesignerField from '../components/forms/designer-field.vue'
import DesignerForm from '../components/forms/designer-form.vue'
import InspectorChoiceRow from '../components/panels/inspector-choice-row.vue'
import InspectorField from '../components/panels/inspector-field.vue'
import {
  getPanelToggle,
  planInspectorPanel,
} from '../components/panels/inspector-panel-layout'
import FormBlock from '../components/ui/form-block.vue'
import { getEditorContext } from '../context/editor-context'
import { useEditorStore } from '../stores/editor-store'

let pinia: ReturnType<typeof createPinia>

registerBuiltinElements()

beforeEach(() => {
  localStorage.clear()
  pinia = createPinia()
  setActivePinia(pinia)
  useEditorStore().document.create()
})

afterEach(() => {
  disposePinia(pinia)
})

const panelKeys = [
  [
    'text',
    [
      'text',
      'fontFamily',
      'fontSize',
      'fontWeight',
      'fontStyle',
      'textAlign',
      'verticalAlign',
      'color',
      'background',
    ],
  ],
  ['rect', ['fill', 'stroke', 'strokeWidth', 'dash', 'radius']],
  ['ellipse', ['fill', 'stroke', 'strokeWidth', 'dash']],
  ['line', ['color', 'strokeWidth', 'dash']],
  ['pen-path', ['stroke', 'strokeWidth', 'closed']],
  ['image', ['src', 'fit']],
  ['barcode', ['value', 'format', 'displayValue', 'color', 'background']],
  ['qrcode', ['value', 'color', 'background']],
  ['table', ['background', 'fontFamily', 'fontSize', 'color']],
] as const

const primaryKeys: Record<(typeof panelKeys)[number][0], string[]> = {
  barcode: ['value'],
  ellipse: ['fill', 'stroke'],
  image: ['src', 'fit'],
  line: ['color', 'strokeWidth'],
  'pen-path': ['stroke', 'strokeWidth'],
  qrcode: ['value'],
  rect: ['fill', 'stroke'],
  table: ['heightMode', 'minRowHeightMm'],
  text: ['text', 'fontSize', 'lineHeight', 'fontWeight', 'fontStyle'],
}

describe('inspector presentation', () => {
  it('shows only shared batch fields and writes mixed values to every selected node', async () => {
    const store = useEditorStore()
    const first = store.element.add('text')
    const second = store.element.add('text')
    if (!first || !second) {
      throw new Error('Missing selected elements')
    }
    store.element.updateProps(second.id, { fontSize: 24, text: 'Keep content' })
    store.selection.set([first.id, second.id])
    store.ui.openDialog('element')
    const dialog = shallowMount(ElementDialog, {
      global: { renderStubDefaultSlot: true },
    })
    const fields = dialog.findAllComponents(InspectorField)
    const keys = fields.map((field) => field.props('field').key)
    expect(keys).toContain('fontSize')
    expect(keys).toContain('width')
    expect(keys).not.toContain('text')
    expect(keys).not.toContain('autoHeight')
    dialog.unmount()

    const currentFirst = store.element.get(first.id)
    const currentSecond = store.element.get(second.id)
    if (!currentFirst || !currentSecond) {
      throw new Error('Missing selected elements after preview')
    }
    const field = shallowMount(InspectorField, {
      global: { renderStubDefaultSlot: true },
      props: {
        field: {
          batchEditable: true,
          key: 'fontSize',
          label: 'Size',
          type: 'number',
        },
        node: currentFirst,
        nodes: [currentFirst, currentSecond],
      },
    })
    const form = field.getComponent(DesignerForm)
    expect(form.props('modelValue')).toEqual({ value: undefined })
    form.vm.$emit('update:modelValue', { value: 32 })
    await nextTick()
    expect(currentFirst.props.fontSize).toBe(32)
    expect(currentSecond.props.fontSize).toBe(32)
    expect(currentSecond.props.text).toBe('Keep content')
    expect(form.props('modelValue')).toEqual({ value: 32 })
    field.unmount()
  })

  it('closes settings for mixed element types even when opened directly', () => {
    const store = useEditorStore()
    const first = store.element.add('text')
    const second = store.element.add('rect')
    if (!first || !second) {
      throw new Error('Missing selected elements')
    }
    store.selection.set([first.id, second.id])
    expect(store.selection.sameType).toBe(false)
    store.ui.openDialog('element')
    const dialog = shallowMount(ElementDialog)
    expect(store.ui.activeDialog.name).toBe(null)
    dialog.unmount()
  })
  it.each(panelKeys)(
    'limits the %s panel to core fields without changing the dialog schema',
    (type, expectedKeys) => {
      const expectedPanelKeys: readonly string[] = expectedKeys
      const store = useEditorStore()
      const node = store.element.add(type)
      if (!node) {
        throw new Error('Missing element')
      }
      store.selection.set([node.id])
      const definition = elementRegistry.get(type)
      const sections = definition?.inspectorSections ?? []
      const originalFields = sections.flatMap((section) => section.fields)
      const { primary, secondary } = planInspectorPanel(sections, node)
      function keys(cards: InspectorSection[]): string[] {
        return cards.flatMap((card) => card.fields.map((field) => field.key))
      }
      expect(keys(primary)).toEqual(primaryKeys[type])
      if (type === 'table') {
        expect(secondary.map((card) => keys([card]))).toEqual([
          ['background', 'color'],
          ['fontFamily', 'fontSize'],
        ])
        expect(secondary[0].title).toBe('表格样式')
      } else {
        expect(keys(secondary)).toEqual(
          expectedPanelKeys.filter((key) => !primaryKeys[type].includes(key)),
        )
      }
      for (const field of [...primary, ...secondary].flatMap(
        (card) => card.fields,
      )) {
        expect(originalFields).toContain(field)
      }
      expect(
        getPanelInspectorSections(sections, node).flatMap((section) => {
          return section.fields.map((field) => field.key)
        }),
      ).toEqual(expectedKeys)
      expect(sections.flatMap((section) => section.fields)).toEqual(
        originalFields,
      )
      store.ui.openDialog('element')
      const dialog = shallowMount(ElementDialog, {
        global: { renderStubDefaultSlot: true },
      })
      const dialogKeys = dialog
        .findAllComponents(InspectorField)
        .map((field) => {
          return field.props('field').key
        })
      for (const row of dialog.findAllComponents(InspectorChoiceRow)) {
        dialogKeys.push(...row.props('fields').map((field) => field.key))
      }
      const workspace = dialog.findComponent(ElementSettingsWorkspace)
      if (workspace.exists()) {
        dialogKeys.push(
          ...workspace.props('sections').flatMap((section) => {
            return section.fields.map((field) => field.key)
          }),
        )
      }
      for (const field of originalFields) {
        expect(dialogKeys.includes(field.key)).toBe(
          (type === 'table' && field.key === 'headerVisible') ||
            (field.showIf?.(node.props) ?? true),
        )
      }
      dialog.unmount()
    },
  )

  it('keeps same-title cards distinct when an earlier section becomes invisible', () => {
    const node = useEditorStore().element.add('text')
    if (!node) {
      throw new Error('Missing element')
    }
    let visible = true
    const sections: InspectorSection[] = [
      {
        fields: [
          {
            key: 'source',
            label: 'Source',
            showIf: () => visible,
            type: 'number',
          },
        ],
        title: 'Common',
      },
      {
        advanced: true,
        fields: [
          { key: 'size', label: 'Size', type: 'number' },
          { advanced: false, key: 'style', label: 'Style', type: 'number' },
          { key: 'other', label: 'Other', type: 'number' },
        ],
        panel: { primary: ['size', 'size'] },
        title: 'Common',
      },
    ]
    const initial = planInspectorPanel(sections, node)
    expect(initial.primary[0].fields.map((field) => field.key)).toEqual([
      'size',
    ])
    expect(initial.secondary.map((card) => card.sourceIndex)).toEqual([0, 1])

    visible = false
    const updated = planInspectorPanel(sections, node)
    expect(updated.secondary.map((card) => card.sourceIndex)).toEqual([1])
    expect(updated.secondary[0].fields.map((field) => field.key)).toEqual([
      'style',
    ])
  })

  it('uses side-panel toggles only for independent fields', () => {
    const field = {
      key: 'weight',
      label: 'Weight',
      panelToggle: {
        active: ['bold'],
        label: 'Bold',
        off: 'normal',
        on: 'bold',
      },
      type: 'select',
    } as const
    expect(getPanelToggle(field)).toBe(field.panelToggle)
    expect(getPanelToggle({ ...field, bindable: true })).toBeUndefined()
    expect(getPanelToggle({ ...field, presentation: 'inset' })).toBeUndefined()
    expect(
      getPanelToggle({
        ...field,
        iconChoiceInheritance: {
          getEffectiveValue: () => 'bold',
          label: 'Inherit',
        },
      }),
    ).toBeUndefined()
  })

  it('preserves independent dialog workspaces through nested template navigation and undo', async () => {
    const ctx = getEditorContext()
    const store = ctx.store()
    const dispose = installDomainCommands(ctx)
    const source = store.element.add('table')
    if (!source) {
      throw new Error('Missing table')
    }
    store.element.updateProps(source.id, {
      overflow: { ...(source.props.overflow as object), enabled: true },
    })
    const settings = source.props.overflow as { templateId: string }
    const target = store.template.get(settings.templateId)
    if (!target) {
      throw new Error('Missing continuation template')
    }
    const nested = store.template.create()
    store.selection.set([source.id])
    store.ui.openDialog('element')
    const wrapper = mount(
      defineComponent({
        setup() {
          return () =>
            h(
              DialogSessionHost,
              { name: 'element' },
              {
                default: ({ session }: { session: DialogSession }) =>
                  h(ElementDialog, { session }),
              },
            )
        },
      }),
      {
        global: {
          stubs: {
            BaseDialog: { template: '<div><slot /></div>' },
            DesignerForm: true,
            InspectorFieldPanel: true,
            TButton: true,
            TInput: true,
            TSelect: true,
          },
        },
      },
    )
    try {
      const workspace = wrapper.getComponent(ElementSettingsWorkspace)
      const group = workspace.findAll('[data-settings-group]').at(-1)
      if (!group) {
        throw new Error('Missing settings group')
      }
      await group.trigger('click')
      const tab = workspace.props('modelValue')
      const search = workspace.get<HTMLInputElement>('input[type=search]')
      await search.setValue('header')
      const scroll = workspace.get(
        '[data-test-part="settings-workspace__scroll"]',
      ).element
      scroll.scrollTop = 120
      await ctx.commands.execute('continuation.editLayout', target.id)
      await nextTick()
      expect(wrapper.findAllComponents(ElementSettingsWorkspace)).toHaveLength(
        1,
      )
      expect(workspace.props('node').id).toBe(source.id)
      const child = store.scope.active.elements[0]
      if (!child) {
        throw new Error('Missing continuation element')
      }
      store.selection.set([child.id])
      store.ui.openDialog('element')
      await nextTick()
      expect(wrapper.findAllComponents(ElementSettingsWorkspace)).toHaveLength(
        2,
      )
      await ctx.commands.execute('continuation.editLayout', nested.id)
      store.element.add('text')
      store.history.undo()
      expect(store.template.editingId).toBe(nested.id)
      await ctx.commands.execute('template.exitEdit')
      await nextTick()
      expect(store.template.editingId).toBe(target.id)
      expect(store.selection.ids).toEqual([child.id])
      await ctx.commands.execute('template.exitEdit')
      await nextTick()
      expect(wrapper.findAllComponents(ElementSettingsWorkspace)).toHaveLength(
        1,
      )
      expect(
        wrapper.getComponent(ElementSettingsWorkspace).element ===
          workspace.element,
      ).toBe(true)
      expect(workspace.props('modelValue')).toBe(tab)
      expect(search.element.value).toBe('header')
      expect(scroll.scrollTop).toBe(120)
      expect(store.selection.ids).toEqual([source.id])
      store.ui.closeDialog()
      await nextTick()
      expect(wrapper.findAllComponents(ElementSettingsWorkspace)).toHaveLength(
        0,
      )
      store.ui.openDialog('element')
      await nextTick()
      expect(
        wrapper.getComponent(ElementSettingsWorkspace).props('modelValue'),
      ).toBe('__basic__')
    } finally {
      wrapper.unmount()
      dispose()
    }
  })

  it('shows inherited continuation settings and updates dependent fields', async () => {
    const store = useEditorStore()
    const source = store.element.add('table')
    if (!source) {
      throw new Error('Missing source table')
    }
    store.element.updateProps(source.id, {
      overflow: { ...(source.props.overflow as object), enabled: true },
    })
    const settings = source.props.overflow as { elementId: string }
    const target = store.element.get(settings.elementId)
    if (!target) {
      throw new Error('Missing continuation table')
    }
    store.element.updateProps(source.id, { summary: { enabled: true } })
    store.selection.set([target.id])
    store.ui.openDialog('element')
    const dialog = shallowMount(ElementDialog, {
      global: { renderStubDefaultSlot: true },
    })
    function getRenderedKeys(): string[] {
      return dialog
        .getComponent(ElementSettingsWorkspace)
        .props('sections')
        .flatMap((section) => section.fields.map((field) => field.key))
    }
    try {
      expect(getRenderedKeys()).toEqual(
        expect.arrayContaining([
          'headerVisible',
          'headerHeightMode',
          'pagination.fixedRows',
          'summary.position',
        ]),
      )
      const field = dialog
        .getComponent(ElementSettingsWorkspace)
        .props('sections')
        .flatMap((section) => section.fields)
        .find((item) => item.key === 'headerVisible')
      if (!field) {
        throw new Error('Missing header visibility field')
      }
      const patch = field.value?.set(target, false)
      if (!patch) {
        throw new Error('Missing continuation accessor')
      }
      store.element.update(target.id, patch)
      await nextTick()
      expect(getRenderedKeys()).not.toContain('headerHeightMode')
      store.history.undo()
      store.selection.set([target.id])
      store.ui.openDialog('element')
      await nextTick()
      expect(getRenderedKeys()).toContain('headerHeightMode')
    } finally {
      dialog.unmount()
    }
  })

  it('supports registered section defaults, field overrides and conditional visibility', () => {
    const node = createElement('rect')
    const sections: InspectorSection[] = [
      {
        advanced: true,
        fields: [
          { key: 'detail', label: 'Detail', type: 'string' },
          { advanced: false, key: 'core', label: 'Core', type: 'number' },
        ],
        title: 'Custom',
      },
      {
        fields: [
          {
            key: 'hidden',
            label: 'Hidden',
            showIf: () => false,
            type: 'string',
          },
        ],
        title: 'Hidden',
      },
    ]
    expect(getPanelInspectorSections(sections, node)).toEqual([
      { ...sections[0], fields: [sections[0].fields[1]] },
    ])
    expect(sections[0].fields).toHaveLength(2)
  })

  it('hides empty section titles and restores settings when summary and header switches change', async () => {
    const store = useEditorStore()
    const node = store.element.add('table')
    if (!node) {
      throw new Error('Missing table element')
    }
    store.selection.set([node.id])
    store.ui.openDialog('element')
    const dialog = shallowMount(ElementDialog, {
      global: { renderStubDefaultSlot: true },
    })
    function sectionTitles(): string[] {
      return [
        ...dialog.findAllComponents(FormBlock).map((section) => {
          return section.props('title')
        }),
        ...dialog
          .getComponent(ElementSettingsWorkspace)
          .props('sections')
          .map((section) => section.title),
      ]
    }

    try {
      expect(sectionTitles()).toContain('行与列')
      expect(sectionTitles()).not.toContain('汇总行排版')
      expect(sectionTitles()).not.toContain('汇总行样式')
      store.element.updateProps(node.id, {
        pagination: { crossPage: true },
        summary: { enabled: true, style: { color: '#ff0000' } },
      })
      await nextTick()
      expect(sectionTitles()).toContain('汇总行排版')
      expect(sectionTitles()).toContain('汇总行样式')
      expect(sectionTitles()).not.toContain('表头高度')
      expect(sectionTitles()).toContain('行与单元格尺寸')
      expect(sectionTitles()).toEqual(
        expect.arrayContaining(['背景与文字', '对齐与间距', '表头边框']),
      )
      expect(sectionTitles()).toContain('表头分页')

      store.element.updateProps(node.id, {
        headerVisible: false,
        summary: {
          ...(node.props.summary as Record<string, unknown>),
          enabled: false,
        },
      })
      await nextTick()
      expect(sectionTitles()).toContain('行与列')
      expect(sectionTitles()).not.toContain('汇总行排版')
      expect(sectionTitles()).not.toContain('汇总行样式')
      expect(sectionTitles()).not.toContain('表头高度')
      for (const title of ['背景与文字', '对齐与间距', '表头边框']) {
        expect(sectionTitles()).not.toContain(title)
      }
      expect(sectionTitles()).not.toContain('表头分页')

      store.element.updateProps(node.id, {
        headerVisible: true,
        pagination: { crossPage: false },
        summary: {
          ...(node.props.summary as Record<string, unknown>),
          enabled: true,
        },
      })
      await nextTick()
      expect(sectionTitles()).toContain('汇总行样式')
      expect(sectionTitles()).toEqual(
        expect.arrayContaining(['背景与文字', '对齐与间距', '表头边框']),
      )
      expect(sectionTitles()).not.toContain('表头分页')
      expect(node.props.summary).toMatchObject({ style: { color: '#ff0000' } })
    } finally {
      dialog.unmount()
    }
  })

  it('gives textarea controls full width in both views', () => {
    const wrapper = shallowMount(InspectorField, {
      props: {
        field: { key: 'content', label: 'Content', type: 'textarea' },
        node: createElement('text'),
      },
    })
    expect(wrapper.getComponent(DesignerField).props('stacked')).toBe(true)
    wrapper.unmount()
  })

  it('keeps image source labels aligned with adjacent fields', () => {
    const wrapper = shallowMount(InspectorField, {
      props: {
        field: { key: 'src', label: '图片来源', type: 'image' },
        node: createElement('image'),
      },
    })
    expect(wrapper.getComponent(DesignerField).props('stacked')).toBe(false)
    wrapper.unmount()
  })

  it('honors explicit inline layout for custom fields', () => {
    const wrapper = shallowMount(InspectorField, {
      props: {
        field: {
          key: 'content',
          label: 'Content',
          stacked: false,
          type: 'textarea',
        },
        node: createElement('text'),
      },
    })
    expect(wrapper.getComponent(DesignerField).props('stacked')).toBe(false)
    wrapper.unmount()
  })
})
