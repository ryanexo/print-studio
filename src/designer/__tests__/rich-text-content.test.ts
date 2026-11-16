// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { nextTick } from 'vue'

import type { TextContent } from '@/core/render/rich-text'

import { registerBuiltinElements } from '@/elements'

import FieldTextContent from '../components/fields/field-text-content.vue'
import InspectorField from '../components/panels/inspector-field.vue'
import { getEditorContext } from '../context/editor-context'
import { tdesignFormsPlugin } from '../plugins/tdesign-forms'

let pinia: ReturnType<typeof createPinia>
const wrappers: ReturnType<typeof mount>[] = []
let dispose: (() => void) | void
const ctx = getEditorContext()

beforeEach(() => {
  pinia = createPinia()
  setActivePinia(pinia)
  registerBuiltinElements()
  ctx.store().document.create()
  dispose = tdesignFormsPlugin.setup(ctx)
})
afterEach(() => {
  wrappers.splice(0).forEach((wrapper) => wrapper.unmount())
  dispose?.()
  disposePinia(pinia)
})

function mountField() {
  const node = ctx.store().element.add('text')
  if (!node) {
    throw new Error('Missing text element')
  }
  ctx.store().element.updateProps(node.id, {
    content: { format: 'plain', value: 'First\nSecond' },
  })
  ctx.store().history.reset()
  const definition = ctx.elements.get('text')
  if (!definition) {
    throw new Error('Missing text definition')
  }
  const field = definition.inspectorSections
    .flatMap((section) => section.fields)
    .find((item) => item.key === 'content')
  if (!field) {
    throw new Error('Missing content field')
  }
  const wrapper = mount(InspectorField, {
    props: { field, node, onCommit: () => ctx.store().history.commit() },
  })
  wrappers.push(wrapper)
  return { node, wrapper }
}

describe('rich text content inspector', () => {
  it('preserves HTML source through format toggles and undo', async () => {
    const { node, wrapper } = mountField()
    const source = '<p><strong>Hello</strong><br>World &amp; friends</p>'
    ctx.store().element.updateProps(node.id, {
      content: { format: 'plain', value: source },
    })
    ctx.store().history.reset()
    await nextTick()
    await wrapper.findComponent({ name: 'TCheckbox' }).vm.$emit('change', true)
    await nextTick()
    expect(node.props.content).toEqual({ format: 'rich', value: source })
    expect(wrapper.get('textarea').element.value).toBe(source)
    expect(wrapper.findAll('textarea')).toHaveLength(1)
    expect(wrapper.find('.rich-text-block-field').exists()).toBe(false)
    await wrapper.findComponent({ name: 'TCheckbox' }).vm.$emit('change', false)
    await nextTick()
    expect(node.props.content).toEqual({ format: 'plain', value: source })
    ctx.store().history.undo()
    expect(ctx.store().element.get(node.id)?.props.content).toEqual({
      format: 'rich',
      value: source,
    })
  })

  it('accepts HTML source without changing the original object', async () => {
    const original: TextContent = { format: 'rich', value: '<b>Before</b>' }
    const wrapper = mount(FieldTextContent, { props: { modelValue: original } })
    wrappers.push(wrapper)
    await wrapper.get('textarea').setValue('<em>After</em>')
    await wrapper.get('textarea').trigger('blur')
    expect(wrapper.emitted('update:modelValue')?.at(-1)?.[0]).toEqual({
      format: 'rich',
      value: '<em>After</em>',
    })
    expect(wrapper.emitted('commit')).toHaveLength(1)
    expect(original).toEqual({ format: 'rich', value: '<b>Before</b>' })
  })
})
