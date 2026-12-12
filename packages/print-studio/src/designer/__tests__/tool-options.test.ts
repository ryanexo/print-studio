// @vitest-environment jsdom
import { shallowMount } from '@vue/test-utils'
import { afterAll, afterEach, describe, expect, it } from 'vitest'
import { nextTick } from 'vue'

import { installBuiltinCommands } from '../commands/builtins'
import OptionsBar from '../components/bars/options-bar.vue'
import ToolOptionField from '../components/bars/tool-option-field.vue'
import DesignerForm from '../components/forms/designer-form.vue'
import {
  createEditorRuntime,
  EditorContextKey,
} from '../context/editor-runtime'

const context = createEditorRuntime({ persistPreferences: false })
installBuiltinCommands(context)
const store = context.store()
const wrappers: ReturnType<typeof shallowMount>[] = []

function mountOptions() {
  const wrapper = shallowMount(OptionsBar, {
    global: {
      provide: { [EditorContextKey as symbol]: context },
      stubs: {
        OverflowRow: false,
        PopupLayerTooltip: { template: '<div><slot /></div>' },
        teleport: true,
        ToolOptionField: false,
      },
    },
  })
  wrappers.push(wrapper)
  return wrapper
}

afterEach(() => {
  for (const wrapper of wrappers.splice(0)) {
    wrapper.unmount()
  }
  store.selection.clear()
  store.document.create()
  store.view.setTool('select')
})

afterAll(() => {
  context.dispose?.()
})

describe('tool options', () => {
  it('identifies creation defaults and selected edits without mixing unrelated tools', async () => {
    const node = store.element.add('text')
    if (!node) {
      throw new Error('Missing text element')
    }
    store.selection.set([node.id])
    const wrapper = mountOptions()
    expect(
      wrapper.get('[data-test-part="options-bar__context"]').text(),
    ).toContain('编辑选区')
    store.view.setTool('element:text')
    await nextTick()
    expect(
      wrapper.get('[data-test-part="options-bar__context"]').text(),
    ).toContain('编辑选区')
    store.view.setTool('element:rect')
    await nextTick()
    expect(wrapper.get('[data-test-part="options-bar__context"]').text()).toBe(
      '矩形 · 创建默认值',
    )
    expect(wrapper.find('[data-tool-option="fontSize"]').exists()).toBe(false)
    wrapper
      .get('[data-tool-option="fill"]')
      .getComponent(DesignerForm)
      .vm.$emit('update:modelValue', { value: '#123456' })
    expect(store.element.createToolElement('rect').props.fill).toBe('#123456')
    expect(store.element.get(node.id)?.props).not.toHaveProperty('fill')
  })

  it('does not choose one element type for a mixed selection', () => {
    const text = store.element.add('text')
    const rect = store.element.add('rect')
    if (!text || !rect) {
      throw new Error('Missing elements')
    }
    store.selection.set([text.id, rect.id])
    const wrapper = mountOptions()
    expect(wrapper.findAllComponents(ToolOptionField)).toHaveLength(0)
    expect(
      wrapper.get('[data-test-part="options-bar__context"]').text(),
    ).toContain('2')
  })
  it('isolates nested tool defaults from created document elements', () => {
    store.element.updateToolProps('table', { pagination: { crossPage: false } })
    const first = store.element.createToolElement('table')
    const second = store.element.createToolElement('table')
    expect(first.props.pagination).not.toBe(second.props.pagination)
    expect(first.props.pagination).not.toBe(
      store.element.toolProps.table.pagination,
    )
  })
  it('reads isolated tool properties without entering the action chain', () => {
    store.element.updateToolProps('table', { pagination: { crossPage: false } })
    const actions: string[] = []
    const stop = store.element.$onAction(({ name }) => {
      actions.push(name)
    })

    try {
      const first = store.element.getToolProps('table')
      const second = store.element.getToolProps('table')
      expect(first).toEqual(store.element.createToolElement('table').props)
      expect(first.pagination).not.toBe(second.pagination)
      expect(first.pagination).not.toBe(
        store.element.toolProps.table.pagination,
      )
      expect(actions).toEqual(['createToolElement'])
    } finally {
      stop()
    }
  })
  it('retains per-tool defaults and uses them in creation drafts without editing the document', async () => {
    store.view.setTool('element:text')
    const wrapper = mountOptions()
    const original = JSON.stringify(store.document.data)
    const font = wrapper.get('[data-tool-option="fontSize"]')
    font.getComponent(DesignerForm).vm.$emit('update:modelValue', { value: 28 })
    await nextTick()
    expect(JSON.stringify(store.document.data)).toBe(original)
    expect(store.element.createToolElement('text').props.fontSize).toBe(28)
    store.view.setTool('element:rect')
    await nextTick()
    store.view.setTool('element:text')
    await nextTick()
    expect(
      wrapper
        .get('[data-tool-option="fontSize"]')
        .getComponent(DesignerForm)
        .props('modelValue'),
    ).toEqual({ value: 28 })
    const draft = store.element.createToolElement('text')
    store.element.setDraft(draft, store.page.activeId)
    store.element.updateToolProps('text', { fontSize: 30 })
    expect(store.element.draftElement?.props.fontSize).toBe(30)
    const created = store.element.commitDraft()
    expect(created?.props.fontSize).toBe(30)
    store.history.undo()
    expect(store.element.get(created?.id ?? '')).toBeUndefined()
  })

  it('updates selected elements immediately and commits an undoable edit on blur', async () => {
    const node = store.element.add('text')
    if (!node) {
      throw new Error('Missing text element')
    }
    const previousSize = node.props.fontSize
    store.selection.set([node.id])
    const wrapper = mountOptions()
    const form = wrapper
      .get('[data-tool-option="fontSize"]')
      .getComponent(DesignerForm)
    form.vm.$emit('update:modelValue', { value: 36 })
    await nextTick()
    expect(store.element.get(node.id)?.props.fontSize).toBe(36)
    const control = form.props('schema')[0]
    if ('props' in control && control.props && 'onBlur' in control.props) {
      const blur = control.props.onBlur as () => void
      blur()
    }
    store.history.undo()
    expect(store.element.get(node.id)?.props.fontSize).toBe(previousSize)
    store.history.redo()
    expect(store.element.get(node.id)?.props.fontSize).toBe(36)
  })

  it('supports mixed values and batch edits, and prevents edits to locked selections', async () => {
    const first = store.element.add('text')
    const second = store.element.add('text')
    if (!first || !second) {
      throw new Error('Missing text elements')
    }
    store.element.updateProps(second.id, { fontSize: 40 })
    store.selection.set([first.id, second.id])
    const wrapper = mountOptions()
    const form = wrapper
      .get('[data-tool-option="fontSize"]')
      .getComponent(DesignerForm)
    expect(form.props('modelValue')).toEqual({ value: undefined })
    form.vm.$emit('update:modelValue', { value: 24 })
    await nextTick()
    expect(
      store.selection.nodes.every((node) => node.props.fontSize === 24),
    ).toBe(true)
    store.history.commit()
    store.element.update(second.id, { locked: true })
    await nextTick()
    expect(
      wrapper.get('[data-tool-option="fontSize"]').attributes(),
    ).toHaveProperty('inert')
    form.vm.$emit('update:modelValue', { value: 60 })
    expect(
      store.selection.nodes.every((node) => node.props.fontSize === 24),
    ).toBe(true)
  })

  it('provides fields for every registered element tool and responds to tool changes', async () => {
    const wrapper = mountOptions()
    for (const definition of context.elements.list()) {
      store.selection.clear()
      store.view.setTool(`element:${definition.type}`)
      await nextTick()
      expect(
        wrapper.findAllComponents(ToolOptionField).length,
        definition.type,
      ).toBeGreaterThan(0)
    }
    store.view.setTool('hand')
    await nextTick()
    expect(wrapper.findAllComponents(ToolOptionField)).toHaveLength(0)
    const form = wrapper.getComponent(DesignerForm)
    form.vm.$emit('update:modelValue', { zoom: 125 })
    expect(store.view.zoom).toBe(1.25)
  })
})
