// @vitest-environment jsdom
import { shallowMount } from '@vue/test-utils'
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { InspectorSection } from '@/core/types'

import { createElement } from '@/core/document-model'
import { getPanelInspectorSections } from '@/core/inspector'
import { elementRegistry, registerBuiltinElements } from '@/elements'

import ElementDialog from '../components/dialogs/element-dialog.vue'
import DesignerField from '../components/forms/designer-field.vue'
import ControlPanel from '../components/panels/control-panel.vue'
import InspectorField from '../components/panels/inspector-field.vue'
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
      for (const field of originalFields) {
        expect(dialogKeys).toContain(field.key)
      }
      dialog.unmount()
    },
  )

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
