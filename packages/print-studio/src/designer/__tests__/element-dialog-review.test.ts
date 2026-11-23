// @vitest-environment jsdom
import { mount, shallowMount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { nextTick } from 'vue'

import type { InspectorSection } from '@/core/types'

import { rectElement } from '@/elements/definitions/rect-element'

import ElementDialog from '../components/dialogs/element-dialog.vue'
import ElementSettingsWorkspace from '../components/dialogs/element-settings-workspace.vue'
import InspectorFieldPanel from '../components/panels/inspector-field.vue'
import {
  createEditorRuntime,
  EditorContextKey,
} from '../context/editor-runtime'

describe('element settings dialog', () => {
  it('only includes batch fields visible in the same section for every element', () => {
    const context = createEditorRuntime({ persistPreferences: false })
    const definition = {
      ...rectElement,
      inspectorSections: [
        {
          fields: [
            {
              batchEditable: true,
              key: 'sharedKey',
              label: 'First setting',
              showIf: (props: Record<string, unknown>) => props.first === true,
              type: 'string' as const,
            },
          ],
          tab: 'First group',
          title: 'Settings',
        },
        {
          fields: [
            {
              batchEditable: true,
              key: 'sharedKey',
              label: 'Second setting',
              showIf: (props: Record<string, unknown>) => props.first !== true,
              type: 'string' as const,
            },
          ],
          tab: 'Second group',
          title: 'Settings',
        },
        {
          fields: [
            {
              batchEditable: true,
              key: 'common',
              label: 'Common setting',
              type: 'string' as const,
            },
          ],
          title: 'Common',
        },
      ],
      type: 'batch-section-test',
    }
    context.elements.register(definition)
    const store = context.store()
    const first = store.element.add(definition.type)
    const second = store.element.add(definition.type)
    if (!first || !second) {
      context.dispose?.()
      throw new Error('Missing test elements')
    }
    store.element.updateProps(first.id, { first: true })
    store.selection.set([first.id, second.id])
    store.ui.openDialog('element')
    const dialog = shallowMount(ElementDialog, {
      global: {
        provide: { [EditorContextKey as symbol]: context },
        renderStubDefaultSlot: true,
      },
    })
    try {
      const keys = dialog
        .findAllComponents(InspectorFieldPanel)
        .map((field) => {
          return field.props('field').key
        })
      expect(keys).toContain('common')
      expect(keys).not.toContain('sharedKey')
    } finally {
      dialog.unmount()
      context.dispose?.()
    }
  })

  it('keeps search results distinct across groups and exposes the active navigation', async () => {
    const context = createEditorRuntime({ persistPreferences: false })
    const node = context.store().element.add('rect')
    if (!node) {
      context.dispose?.()
      throw new Error('Missing test element')
    }
    const sections: InspectorSection[] = [
      {
        fields: [{ key: 'first', label: 'First', type: 'string' }],
        tab: 'First group',
        title: 'Shared',
      },
      {
        fields: [{ key: 'second', label: 'Target', type: 'string' }],
        tab: 'Second group',
        title: 'Shared',
      },
    ]
    const workspace = mount(ElementSettingsWorkspace, {
      global: {
        provide: { [EditorContextKey as symbol]: context },
        stubs: {
          InspectorFieldPanel: true,
          TButton: true,
          TInput: true,
          TSelect: true,
        },
      },
      props: { modelValue: '__basic__', node, sections },
    })
    try {
      const navigation = workspace.get(
        '[data-component~="settings-workspace__navigation"]',
      )
      expect(navigation.get('button').attributes('aria-current')).toBe('page')

      await workspace.setProps({ modelValue: 'First group' })
      expect(
        navigation
          .get('[data-settings-group="First group"]')
          .attributes('aria-current'),
      ).toBe('page')

      const search = workspace.getComponent({ name: 'TInput' })
      search.vm.$emit('update:modelValue', 'Shared')
      await nextTick()
      expect(navigation.find('[aria-current]').exists()).toBe(false)
      const results = workspace.findAll(
        '[data-component~="settings-workspace__section"]',
      )
      expect(results).toHaveLength(2)
      const secondResult = results[1].element

      search.vm.$emit('update:modelValue', 'Target')
      await nextTick()
      expect(
        workspace.findAll('[data-component~="settings-workspace__section"]'),
      ).toHaveLength(1)
      expect(
        workspace.get('[data-component~="settings-workspace__section"]')
          .element,
      ).toBe(secondResult)
    } finally {
      workspace.unmount()
      context.dispose?.()
    }
  })

  it('refreshes the preview and collects renderer warnings when a definition changes', async () => {
    const context = createEditorRuntime({ persistPreferences: false })
    const definition = {
      ...rectElement,
      toHtml() {
        return '<p>Original preview</p>'
      },
      type: 'settings-preview-test',
    }
    context.elements.register(definition)
    const node = context.store().element.add(definition.type)
    if (!node) {
      context.dispose?.()
      throw new Error('Missing test element')
    }
    const workspace = mount(ElementSettingsWorkspace, {
      global: {
        provide: { [EditorContextKey as symbol]: context },
        stubs: { TButton: true, TInput: true, TSelect: true },
      },
      props: { modelValue: '__basic__', node, sections: [] },
    })
    const release = context.elements.registerScoped(
      {
        ...definition,
        toHtml({ onWarning }) {
          onWarning?.('Renderer warning')
          return '<p>Replacement preview</p>'
        },
      },
      true,
    )
    try {
      await nextTick()
      expect(
        workspace.get('[data-test-part~="settings-workspace__paper"]').text(),
      ).toBe('Replacement preview')
      expect(
        workspace
          .get('[data-test-part~="settings-workspace__warnings"]')
          .text(),
      ).toContain('Renderer warning')

      release()
      await nextTick()
      expect(
        workspace.get('[data-test-part~="settings-workspace__paper"]').text(),
      ).toBe('Original preview')
      expect(
        workspace
          .find('[data-test-part~="settings-workspace__warnings"]')
          .exists(),
      ).toBe(false)
    } finally {
      release()
      workspace.unmount()
      context.dispose?.()
    }
  })
})
