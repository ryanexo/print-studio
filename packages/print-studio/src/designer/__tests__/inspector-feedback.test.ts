// @vitest-environment jsdom
import { shallowMount } from '@vue/test-utils'
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { nextTick, reactive } from 'vue'

import { createElement } from '../../core/document-model'
import { registerBuiltinElements } from '../../elements'
import { qrcodeElement } from '../../elements/definitions/qrcode-element'
import DesignerForm from '../components/forms/designer-form.vue'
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

describe('inspector field feedback', () => {
  it('raises the version atomically and highlights it in both inspector views', async () => {
    const store = useEditorStore()
    const created = store.element.add('qrcode', {
      props: {
        ...qrcodeElement.createProps(),
        value: 'a'.repeat(14),
        version: 1,
      },
    })
    const node = store.element.get(created?.id ?? '')
    if (!node) {
      throw new Error('Missing QR code')
    }
    const fields = qrcodeElement.inspectorSections[0].fields
    const contentField = fields.find((field) => field.key === 'value')
    const versionField = fields.find((field) => field.key === 'version')
    if (!contentField || !versionField) {
      throw new Error('Missing QR inspector fields')
    }
    const global = { renderStubDefaultSlot: true, stubs: { HintText: false } }
    const content = shallowMount(InspectorField, {
      global,
      props: { field: contentField, node, onCommit: store.history.commit },
    })
    const versions = [0, 1].map(() => {
      return shallowMount(InspectorField, {
        global,
        props: { field: versionField, node },
      })
    })

    content.getComponent(DesignerForm).vm.$emit('update:modelValue', {
      value: 'a'.repeat(15),
    })
    store.history.commit()
    await nextTick()

    expect(node.props.version).toBe(2)
    expect(content.find('[role="alert"]').exists()).toBe(false)
    expect(content.find('[role="status"]').exists()).toBe(false)
    for (const version of versions) {
      const notice = version.get('[role="status"]')
      expect(notice.text()).toContain('已自动调整')
      expect(notice.text()).toContain('最低版本 2')
      expect(
        notice.get('[data-component="hint-text"]').attributes('theme'),
      ).toBe('info')
      expect(
        version.find('[data-component="inspector-field__highlight"]').exists(),
      ).toBe(true)
      expect(version.find('[role="alert"]').exists()).toBe(false)
    }

    store.history.undo()
    expect(store.element.get(node.id)?.props).toMatchObject({
      value: 'a'.repeat(14),
      version: 1,
    })
    store.history.redo()
    expect(store.element.get(node.id)?.props).toMatchObject({
      value: 'a'.repeat(15),
      version: 2,
    })

    store.element.updateProps(node.id, { value: 'a'.repeat(16) })
    const restoredNode = store.element.get(node.id)
    if (!restoredNode) {
      throw new Error('Missing restored QR code')
    }
    await versions[0].setProps({ node: restoredNode })
    expect(versions[0].find('[role="status"]').exists()).toBe(true)
    store.element.updateProps(node.id, { version: 0 })
    await nextTick()
    expect(versions[0].find('[role="status"]').exists()).toBe(false)

    content.unmount()
    versions.forEach((version) => version.unmount())
  })

  it('updates capacity errors immediately when related properties change', async () => {
    const node = reactive(createElement('qrcode'))
    node.props = { ...node.props, value: 'a'.repeat(14), version: 1 }
    const field = qrcodeElement.inspectorSections?.[0].fields.find(
      (candidate) => {
        return candidate.key === 'value'
      },
    )
    if (!field) {
      throw new Error('Missing QR content field')
    }
    const wrapper = shallowMount(InspectorField, {
      global: { renderStubDefaultSlot: true, stubs: { HintText: false } },
      props: { field, node },
    })
    const form = wrapper.getComponent(DesignerForm)

    expect(form.props('schema')[0]).toMatchObject({ status: undefined })
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    node.props.value = 'a'.repeat(15)
    await nextTick()
    expect(form.props('schema')[0]).toMatchObject({
      status: 'error',
    })
    const alert = wrapper.get('[role="alert"]')
    expect(alert.text()).toContain('至少 2')
    expect(alert.get('[data-component="hint-text"]').attributes('theme')).toBe(
      'error',
    )

    node.props.version = 0
    await nextTick()
    expect(form.props('schema')[0]).toMatchObject({ status: undefined })
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)

    node.props.value = 'abcdefgh'
    node.props.version = 1
    node.props.level = 'H'
    await nextTick()
    expect(form.props('schema')[0]).toMatchObject({ status: 'error' })

    node.props.level = 'M'
    await nextTick()
    expect(form.props('schema')[0]).toMatchObject({ status: undefined })
    wrapper.unmount()
  })
})
