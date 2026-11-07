// @vitest-environment jsdom
import type { VueWrapper } from '@vue/test-utils'

import { mount } from '@vue/test-utils'
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { nextTick } from 'vue'

import type { ElementNode, InspectorField } from '@/core/types'

import { ZIndexKey } from '@/composables/use-z-index'
import { expressionBinding, propertyBinding } from '@/core/inspector'

import BindingPicker from '../components/binding/binding-picker.vue'
import InspectorFieldPanel from '../components/panels/inspector-field.vue'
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
})

function mountField(node: ElementNode, field: InspectorField) {
  const wrapper = mount(InspectorFieldPanel, {
    attachTo: document.body,
    global: { provide: { [ZIndexKey]: ctx.zIndex } },
    props: { field, node, onCommit: () => ctx.store().history.commit() },
  })
  wrappers.push(wrapper)
  return wrapper
}

function addNode(type = 'text'): ElementNode {
  const node = ctx.store().element.add(type)
  if (!node) {
    throw new Error('Missing test element')
  }
  return node
}

async function applyBinding(
  wrapper: VueWrapper,
  mode: 'append' | 'replace' = 'append',
): Promise<void> {
  await wrapper.get('button').trigger('click')
  wrapper.getComponent(BindingPicker).vm.$emit('apply', 'order.id', mode)
  await nextTick()
  await nextTick()
}

describe('inspector binding hints', () => {
  it.each([false, true])('shows every variable with stacked=%s', (stacked) => {
    const node = addNode()
    ctx.store().element.updateProps(node.id, {
      text: '{{ order.id }} / {{ order.total | number:2 }} / {{ $document.pageNumber }} / {{ order.id }}',
    })
    const wrapper = mountField(node, {
      binding: { appendable: true },
      key: 'text',
      label: 'Text',
      stacked,
      type: 'textarea',
    })
    expect(wrapper.get('.hint-text').text()).toContain(
      'order.id、order.total、$document.pageNumber',
    )
  })

  it('keeps structured binding hints independent of expressions in the input', () => {
    const node = addNode()
    ctx.store().element.update(node.id, {
      bindings: { text: 'orders' },
      props: { ...node.props, text: '{{ unrelated.value }}' },
    })
    const wrapper = mountField(node, {
      binding: propertyBinding('collection'),
      key: 'text',
      label: 'Rows',
      type: 'string',
    })
    expect(wrapper.get('.hint-text').text()).toContain('orders')
    expect(wrapper.get('.hint-text').text()).not.toContain('unrelated')
  })
})

describe('inspector binding insertion', () => {
  it.each(['text', 'barcode', 'qrcode'])(
    'inserts at the saved cursor for %s and supports repeated insertion and undo',
    async (type) => {
      const node = addNode(type)
      const field = ctx.elements
        .get(type)
        ?.inspectorSections?.flatMap((section) => section.fields)
        .find((candidate) => candidate.binding?.appendable)
      if (!field) {
        throw new Error('Missing appendable field')
      }
      ctx.store().element.updateProps(node.id, { [field.key]: 'ABCD' })
      ctx.store().history.reset()
      const wrapper = mountField(node, field)
      const input = wrapper.get<HTMLInputElement | HTMLTextAreaElement>(
        'input, textarea',
      )
      input.element.focus()
      input.element.setSelectionRange(2, 2)
      await input.trigger('focusout')
      await applyBinding(wrapper)
      expect(node.props[field.key]).toBe('AB{{ order.id }}CD')
      expect(input.element.selectionStart).toBe('AB{{ order.id }}'.length)
      expect(document.activeElement).toBe(input.element)

      await applyBinding(wrapper)
      expect(node.props[field.key]).toBe('AB{{ order.id }}{{ order.id }}CD')
      ctx.store().history.undo()
      expect(ctx.store().element.get(node.id)?.props[field.key]).toBe(
        'AB{{ order.id }}CD',
      )
      ctx.store().history.redo()
      expect(ctx.store().element.get(node.id)?.props[field.key]).toBe(
        'AB{{ order.id }}{{ order.id }}CD',
      )
    },
  )

  it.each(['string', 'textarea'] as const)(
    'replaces a selected range in a %s input',
    async (type) => {
      const node = addNode()
      ctx.store().element.updateProps(node.id, { text: 'ABCD' })
      const wrapper = mountField(node, {
        binding: { appendable: true },
        key: 'text',
        label: 'Text',
        type,
      })
      const input = wrapper.get<HTMLInputElement | HTMLTextAreaElement>(
        'input, textarea',
      )
      input.element.setSelectionRange(1, 3)
      await input.trigger('select')
      await applyBinding(wrapper)
      expect(node.props.text).toBe('A{{ order.id }}D')
    },
  )

  it('uses the saved position for an accessor-backed field', async () => {
    const node = addNode()
    ctx.store().element.update(node.id, { name: 'ABCD' })
    const wrapper = mountField(node, {
      binding: { appendable: true },
      key: 'virtual',
      label: 'Name',
      type: 'string',
      value: {
        get(current) {
          return current.name
        },
        set(_current, value) {
          return { name: String(value) }
        },
      },
    })
    const input = wrapper.get<HTMLInputElement>('input')
    input.element.setSelectionRange(0, 0)
    await input.trigger('select')
    await applyBinding(wrapper)
    expect(node.name).toBe('{{ order.id }}ABCD')
    expect(node.props.virtual).toBeUndefined()
  })

  it('appends at the end without a saved cursor and keeps replace semantics', () => {
    const node = addNode()
    node.props.text = 'ABCD'
    const field: InspectorField = { key: 'text', label: 'Text', type: 'string' }
    expect(
      expressionBinding.write(node, field, 'order.id', 'append').props?.text,
    ).toBe('ABCD{{ order.id }}')
    expect(
      expressionBinding.write(node, field, 'order.id', 'replace', {
        end: 2,
        start: 1,
      }).props?.text,
    ).toBe('{{ order.id }}')
  })
})
