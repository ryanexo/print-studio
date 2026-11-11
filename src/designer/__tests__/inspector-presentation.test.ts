// @vitest-environment jsdom
import { shallowMount } from '@vue/test-utils'
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { nextTick } from 'vue'

import type { InspectorSection } from '@/core/types'

import { createElement } from '@/core/document-model'
import { getPanelInspectorSections } from '@/core/inspector'
import { elementRegistry, registerBuiltinElements } from '@/elements'

import ElementDialog from '../components/dialogs/element-dialog.vue'
import ElementSettingsWorkspace from '../components/dialogs/element-settings-workspace.vue'
import DesignerField from '../components/forms/designer-field.vue'
import ControlPanel from '../components/panels/control-panel.vue'
import InspectorField from '../components/panels/inspector-field.vue'
import FormBlock from '../components/ui/form-block.vue'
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
  ['image', ['src', 'fit']],
  ['barcode', ['value', 'format', 'displayValue', 'color', 'background']],
  ['qrcode', ['value', 'color', 'background']],
  ['table', ['background', 'fontFamily', 'fontSize', 'color']],
] as const

describe('inspector presentation', () => {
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
      const panel = shallowMount(ControlPanel, {
        global: { renderStubDefaultSlot: true },
      })
      const renderedKeys = panel
        .findAllComponents(InspectorField)
        .map((field) => {
          return field.props('field').key
        })
      for (const field of originalFields) {
        expect(renderedKeys.includes(field.key)).toBe(
          expectedPanelKeys.includes(field.key),
        )
      }
      expect(
        getPanelInspectorSections(sections, node).flatMap((section) => {
          return section.fields.map((field) => field.key)
        }),
      ).toEqual(expectedKeys)
      expect(sections.flatMap((section) => section.fields)).toEqual(
        originalFields,
      )
      panel.unmount()
      store.ui.openDialog('element')
      const dialog = shallowMount(ElementDialog, {
        global: { renderStubDefaultSlot: true },
      })
      const dialogKeys = dialog
        .findAllComponents(InspectorField)
        .map((field) => {
          return field.props('field').key
        })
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
          field.showIf?.(node.props) ?? true,
        )
      }
      dialog.unmount()
    },
  )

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
      expect(sectionTitles()).toContain('汇总列配置')
      expect(sectionTitles()).not.toContain('汇总行排版')
      expect(sectionTitles()).not.toContain('汇总行样式')
      store.element.updateProps(node.id, {
        pagination: { crossPage: true },
        summary: { enabled: true, style: { color: '#ff0000' } },
      })
      await nextTick()
      expect(sectionTitles()).toContain('汇总行排版')
      expect(sectionTitles()).toContain('汇总行样式')
      expect(sectionTitles()).toContain('表头高度')
      expect(sectionTitles()).toContain('表头样式')
      expect(sectionTitles()).toContain('表头分页')

      store.element.updateProps(node.id, {
        headerVisible: false,
        summary: {
          ...(node.props.summary as Record<string, unknown>),
          enabled: false,
        },
      })
      await nextTick()
      expect(sectionTitles()).toContain('汇总列配置')
      expect(sectionTitles()).not.toContain('汇总行排版')
      expect(sectionTitles()).not.toContain('汇总行样式')
      expect(sectionTitles()).not.toContain('表头高度')
      expect(sectionTitles()).not.toContain('表头样式')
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
      expect(sectionTitles()).toContain('表头样式')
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
