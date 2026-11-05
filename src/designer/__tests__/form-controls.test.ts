// @vitest-environment jsdom
import type { VueWrapper } from '@vue/test-utils'

import { mount } from '@vue/test-utils'
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { Select } from 'tdesign-vue-next'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

import FieldBoolean from '../components/fields/field-boolean.vue'
import FieldImage from '../components/fields/field-image.vue'
import FieldTable from '../components/fields/field-table.vue'
import InspectorField from '../components/panels/inspector-field.vue'
import { getEditorContext } from '../context/editor-context'
import { tdesignFormsPlugin } from '../plugins/tdesign-forms'

const ctx = getEditorContext()
const wrappers: VueWrapper[] = []
let pinia: ReturnType<typeof createPinia>
let disposeForms: (() => void) | void

beforeEach(() => {
  localStorage.clear()
  pinia = createPinia()
  setActivePinia(pinia)
  ctx.store().document.create()
  disposeForms = tdesignFormsPlugin.setup(ctx)
})

afterEach(() => {
  for (const wrapper of wrappers.splice(0)) {
    wrapper.unmount()
  }
  disposeForms?.()
  disposePinia(pinia)
  vi.restoreAllMocks()
})

describe('designer form controls', () => {
  it.each(['string', 'textarea'] as const)(
    'previews %s edits and commits one undoable change on blur',
    async (type) => {
      const store = ctx.store()
      const node = store.element.add('text')
      if (!node) {
        throw new Error('Missing text element')
      }
      const original = node.props.text
      store.history.reset()
      const commit = vi.fn(function () {
        store.history.commit()
      })
      const wrapper = mount(InspectorField, {
        props: {
          field: { key: 'text', label: '内容', type },
          node,
          onCommit: commit,
        },
      })
      wrappers.push(wrapper)

      const input = wrapper.get(type === 'textarea' ? 'textarea' : 'input')
      await input.setValue('First edit')
      await input.setValue('Final edit')
      expect(node.props.text).toBe('Final edit')
      expect(commit).not.toHaveBeenCalled()
      expect(store.history.canUndo).toBe(false)

      await input.trigger('blur')
      expect(commit).toHaveBeenCalledOnce()
      store.history.undo()
      expect(store.element.get(node.id)?.props.text).toBe(original)
    },
  )

  it('previews number edits and commits one undoable change on blur', async () => {
    const store = ctx.store()
    const node = store.element.add('text')
    if (!node) {
      throw new Error('Missing text element')
    }
    const original = node.props.fontSize
    store.history.reset()
    const commit = vi.fn(function () {
      store.history.commit()
    })
    const wrapper = mount(InspectorField, {
      props: {
        field: {
          key: 'fontSize',
          label: '字号',
          min: 1,
          type: 'number',
          unit: 'px',
        },
        node,
        onCommit: commit,
      },
    })
    wrappers.push(wrapper)

    const input = wrapper.get('input')
    await input.setValue('18')
    await input.setValue('24')
    expect(node.props.fontSize).toBe(24)
    expect(commit).not.toHaveBeenCalled()
    expect(store.history.canUndo).toBe(false)
    expect(wrapper.text()).toContain('px')

    await input.trigger('blur')
    expect(commit).toHaveBeenCalledOnce()
    store.history.undo()
    expect(store.element.get(node.id)?.props.fontSize).toBe(original)
  })

  it('commits select changes after writing the new value to the element', async () => {
    const store = ctx.store()
    const node = store.element.add('text')
    if (!node) {
      throw new Error('Missing text element')
    }
    const original = node.props.textAlign
    store.history.reset()
    const commit = vi.fn(function () {
      store.history.commit()
    })
    const wrapper = mount(InspectorField, {
      props: {
        field: {
          key: 'textAlign',
          label: '对齐',
          options: [
            { label: '左对齐', value: 'left' },
            { label: '居中', value: 'center' },
          ],
          type: 'select',
        },
        node,
        onCommit: commit,
      },
    })
    wrappers.push(wrapper)

    const control = wrapper.getComponent(Select)
    control.vm.$emit('update:modelValue', 'center')
    expect(node.props.textAlign).toBe('center')
    expect(commit).not.toHaveBeenCalled()
    control.props('onChange')?.('center', {
      selectedOptions: [{ label: '居中', value: 'center' }],
      trigger: 'check',
    })
    await nextTick()

    expect(node.props.textAlign).toBe('center')
    expect(commit).toHaveBeenCalledOnce()
    store.history.undo()
    expect(store.element.get(node.id)?.props.textAlign).toBe(original)
  })

  it('keeps column and row structures aligned when adding and deleting columns', async () => {
    const initial = {
      columns: [{ title: 'Name', width: 1 }],
      rows: [['Sample']],
    }
    const wrapper = mount(FieldTable, {
      props: {
        'onUpdate:propsObject': function (value) {
          void wrapper.setProps({ propsObject: value })
        },
        propsObject: initial,
        tableMode: 'columns',
      },
    })
    wrappers.push(wrapper)

    await wrapper.get('button.t-size-full-width').trigger('click')
    await nextTick()
    expect(wrapper.props('propsObject').rows).toEqual([['Sample', '']])
    expect(initial.columns).toHaveLength(1)
    expect(initial.rows).toEqual([['Sample']])

    await wrapper.get('button[aria-label="删除列"]').trigger('click')
    await nextTick()
    expect(wrapper.props('propsObject').rows).toEqual([['']])
    expect(wrapper.props('propsObject').columns).toHaveLength(1)
    expect(wrapper.emitted('commit')).toHaveLength(2)
  })

  it.each(['click', 'Enter', 'Space'])(
    'commits switch changes via %s after writing the new value to the element',
    async (interaction) => {
      const store = ctx.store()
      const node = store.element.add('text')
      if (!node) {
        throw new Error('Missing text element')
      }
      store.history.reset()
      const wrapper = mount(InspectorField, {
        props: {
          field: { key: 'autoHeight', label: '自动高度', type: 'boolean' },
          node,
          onCommit: function () {
            store.history.commit()
          },
        },
      })
      wrappers.push(wrapper)

      await nextTick()
      const control = wrapper.get('[role="switch"]')
      if (interaction === 'click') {
        await control.trigger('click')
      } else {
        const key = interaction === 'Space' ? ' ' : interaction
        await control.trigger('keydown', { code: interaction, key })
        await control.trigger('keyup', { code: interaction, key })
      }
      expect(node.props.autoHeight).toBe(true)
      expect(control.attributes('aria-checked')).toBe('true')
      store.history.undo()
      expect(store.element.get(node.id)?.props.autoHeight).toBe(false)
    },
  )

  it.each(['disabled', 'readonly'] as const)(
    'prevents edits when the switch is %s',
    async (state) => {
      const wrapper = mount(FieldBoolean, {
        props: { modelValue: false, [state]: true },
      })
      wrappers.push(wrapper)
      await nextTick()
      const control = wrapper.get('[role="switch"]')
      expect(control.attributes('tabindex')).toBe('-1')
      await control.trigger('click')
      await control.trigger('keydown', { code: 'Space', key: ' ' })
      await control.trigger('keyup', { code: 'Space', key: ' ' })
      expect(wrapper.emitted('update:modelValue')).toBeUndefined()
      expect(wrapper.emitted('commit')).toBeUndefined()
    },
  )

  it('commits clearing an image so the inspector can record its history', async () => {
    const wrapper = mount(FieldImage, {
      props: { modelValue: 'https://example.com/image.png' },
    })
    wrappers.push(wrapper)
    await wrapper.get('button.t-button--theme-danger').trigger('click')
    expect(wrapper.emitted('update:modelValue')).toEqual([['']])
    expect(wrapper.emitted('commit')).toHaveLength(1)
  })
})
