import type { VueWrapper } from '@vue/test-utils'

import { mount } from '@vue/test-utils'
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { nextTick } from 'vue'

import type { ElementNode, InspectorField } from '@/core/types'

import { ZIndexKey } from '@/composables/use-z-index'
import {
  expressionBinding,
  propertyBinding,
  readInspectorValue,
  writePropsPatch,
} from '@/core/inspector'
// @vitest-environment jsdom
import { registerBuiltinElements } from '@/elements'

import BindingPicker from '../components/binding/binding-picker.vue'
import InspectorFieldPanel from '../components/panels/inspector-field.vue'
import { getEditorContext } from '../context/editor-context'
import { tdesignFormsPlugin } from '../plugins/tdesign-forms'

registerBuiltinElements()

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

async function insertVariable(wrapper: VueWrapper): Promise<void> {
  await wrapper.get('.variable-text__insert').trigger('click')
  wrapper.getComponent(BindingPicker).vm.$emit('apply', 'order.id')
  await nextTick()
  await nextTick()
}

function selectEditorText(
  wrapper: VueWrapper,
  startOffset: number,
  endOffset: number,
): void {
  const editor = wrapper.get('.variable-text__editor').element
  const range = document.createRange()
  range.setStart(editor.firstChild as Text, startOffset)
  range.setEnd(editor.firstChild as Text, endOffset)
  const selection = document.getSelection()
  selection?.removeAllRanges()
  selection?.addRange(range)
}

describe('inspector binding hints', () => {
  it.each([false, true])(
    'renders every variable as an atomic chip with stacked=%s',
    (stacked) => {
      const node = addNode()
      ctx.store().element.updateProps(node.id, {
        content: {
          format: 'plain',
          value:
            '{{ order.id }} / {{ order.total | number:2 }} / {{ $document.pageNumber }} / {{ order.id }}',
        },
      })
      const wrapper = mountField(node, {
        binding: { appendable: true },
        key: 'content.value',
        label: 'Text',
        stacked,
        type: 'textarea',
      })
      const chips = wrapper.findAll('.variable-text__chip')
      expect(chips).toHaveLength(4)
      expect(
        chips.every((chip) => chip.attributes('contenteditable') === 'false'),
      ).toBe(true)
      expect(chips[2].text()).toBe('当前页码')
      expect(chips[1].attributes('title')).toBe('{{ order.total | number:2 }}')
    },
  )

  it('keeps structured binding hints independent of expressions in the input', () => {
    const node = addNode()
    ctx.store().element.update(node.id, {
      bindings: { 'content.value': 'orders' },
      props: {
        ...node.props,
        content: { format: 'plain', value: '{{ unrelated.value }}' },
      },
    })
    const wrapper = mountField(node, {
      binding: propertyBinding('collection'),
      key: 'content.value',
      label: 'Rows',
      type: 'string',
    })
    expect(wrapper.get('.hint-text').text()).toContain('orders')
    expect(wrapper.get('.hint-text').text()).not.toContain('unrelated')
  })
})

describe('inspector binding insertion', () => {
  it.each(['text', 'barcode', 'qrcode'])(
    'inserts at the caret for %s and supports repeated insertion and undo',
    async (type) => {
      const node = addNode(type)
      let field = ctx.elements
        .get(type)
        ?.inspectorSections?.flatMap((section) => section.fields)
        .find((candidate) => candidate.binding?.appendable)
      if (type === 'text') {
        field = {
          binding: { appendable: true },
          key: 'content.value',
          label: 'Content',
          type: 'textarea',
        }
      }
      if (!field) {
        throw new Error('Missing appendable field')
      }
      ctx
        .store()
        .element.updateProps(
          node.id,
          writePropsPatch(node.props, field.key, 'ABCD'),
        )
      ctx.store().history.reset()
      const wrapper = mountField(node, field)
      selectEditorText(wrapper, 2, 2)
      await insertVariable(wrapper)
      expect(readInspectorValue(node, field)).toBe('AB{{ order.id }}CD')

      await insertVariable(wrapper)
      expect(readInspectorValue(node, field)).toBe(
        'AB{{ order.id }}{{ order.id }}CD',
      )
      ctx.store().history.undo()
      expect(
        readInspectorValue(ctx.store().element.get(node.id) ?? node, field),
      ).toBe('AB{{ order.id }}CD')
      ctx.store().history.redo()
      expect(
        readInspectorValue(ctx.store().element.get(node.id) ?? node, field),
      ).toBe('AB{{ order.id }}{{ order.id }}CD')
    },
  )

  it.each(['string', 'textarea'] as const)(
    'replaces a selected range in a %s input',
    async (type) => {
      const node = addNode()
      ctx.store().element.updateProps(node.id, {
        content: { format: 'plain', value: 'ABCD' },
      })
      const wrapper = mountField(node, {
        binding: { appendable: true },
        key: 'content.value',
        label: 'Text',
        type,
      })
      selectEditorText(wrapper, 1, 3)
      await insertVariable(wrapper)
      expect((node.props.content as undefined | { value: string })?.value).toBe(
        'A{{ order.id }}D',
      )
    },
  )

  it('writes through the accessor of an accessor-backed field', async () => {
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
    selectEditorText(wrapper, 0, 0)
    await insertVariable(wrapper)
    expect(node.name).toBe('{{ order.id }}ABCD')
    expect(node.props.virtual).toBeUndefined()
  })

  it('appends at the end without a caret', async () => {
    const node = addNode()
    ctx.store().element.updateProps(node.id, {
      content: { format: 'plain', value: 'ABCD' },
    })
    const wrapper = mountField(node, {
      binding: { appendable: true },
      key: 'content.value',
      label: 'Text',
      type: 'string',
    })
    document.getSelection()?.removeAllRanges()
    await insertVariable(wrapper)
    expect((node.props.content as undefined | { value: string })?.value).toBe(
      'ABCD{{ order.id }}',
    )
  })

  it('keeps expression binding strategy semantics for custom controls', () => {
    const node = addNode()
    node.props.content = { format: 'plain', value: 'ABCD' }
    const field: InspectorField = {
      key: 'content.value',
      label: 'Text',
      type: 'string',
    }
    expect(
      (
        expressionBinding.write(node, field, 'order.id', 'append').props
          ?.content as undefined | { value: string }
      )?.value,
    ).toBe('ABCD{{ order.id }}')
    expect(
      (
        expressionBinding.write(node, field, 'order.id', 'replace', {
          end: 2,
          start: 1,
        }).props?.content as undefined | { value: string }
      )?.value,
    ).toBe('{{ order.id }}')
  })
})
