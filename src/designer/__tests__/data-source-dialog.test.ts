// @vitest-environment jsdom
import type { VueWrapper } from '@vue/test-utils'

import { mount } from '@vue/test-utils'
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'

import type { DataSourceField } from '@/core/types'

import SchemaTreeEditor from '../components/binding/schema-tree-editor.vue'
import DataSourceDialog from '../components/dialogs/data-source-dialog.vue'
import DesignerForm from '../components/forms/designer-form.vue'
import { getEditorContext } from '../context/editor-context'
import { tdesignFormsPlugin } from '../plugins/tdesign-forms'

const ctx = getEditorContext()
const wrappers: VueWrapper[] = []
const dialogStub = defineComponent({
  props: { title: { required: true, type: String }, visible: Boolean },
  setup(props, { slots }) {
    return () => {
      return props.visible
        ? h('section', { 'aria-label': props.title }, [
            slots.default?.(),
            h('footer', slots.footer?.()),
          ])
        : null
    }
  },
})
let pinia: ReturnType<typeof createPinia>
let disposeForms: (() => void) | void

beforeEach(() => {
  localStorage.clear()
  pinia = createPinia()
  setActivePinia(pinia)
  ctx.store().document.create()
  ctx.store().document.data.dataSources = []
  disposeForms = tdesignFormsPlugin.setup(ctx)
})

afterEach(() => {
  wrappers.splice(0).forEach((wrapper) => wrapper.unmount())
  disposeForms?.()
  disposePinia(pinia)
})

function mountDialog(): VueWrapper {
  ctx.store().dataSource.upsert({
    key: 'data',
    label: '订单',
    schema: [{ name: 'orderNo', type: 'string' }],
  })
  ctx.store().ui.openDialog('datasource')
  const wrapper = mount(DataSourceDialog, {
    global: { stubs: { BaseDialog: dialogStub } },
  })
  wrappers.push(wrapper)
  return wrapper
}

async function clickButton(wrapper: VueWrapper, text: string): Promise<void> {
  const button = wrapper.findAll('button').find((candidate) => {
    return candidate.text() === text
  })
  if (!button) {
    throw new Error(`Missing button: ${text}`)
  }
  await button.trigger('click')
}

describe('data source dialog', () => {
  it('renames the selected source in place and saves further edits to the new key', async () => {
    const wrapper = mountDialog()
    const form = wrapper.getComponent(DesignerForm)
    form.vm.$emit('update:modelValue', { key: ' orders ', label: '订单' })
    await nextTick()
    await clickButton(wrapper, '保存')

    expect(ctx.store().dataSource.list).toHaveLength(1)
    expect(ctx.store().dataSource.has('data')).toBe(false)
    expect(ctx.store().dataSource.get('orders')).toMatchObject({
      key: 'orders',
      label: '订单',
      schema: [{ name: 'orderNo', type: 'string' }],
    })
    expect(wrapper.get('[role="status"]').text()).toBe('数据源已保存')

    ctx.store().history.undo()
    expect(ctx.store().dataSource.list).toHaveLength(1)
    expect(ctx.store().dataSource.has('data')).toBe(true)
    expect(ctx.store().dataSource.has('orders')).toBe(false)
    ctx.store().history.redo()

    form.vm.$emit('update:modelValue', { key: 'orders', label: '订单信息' })
    await nextTick()
    await clickButton(wrapper, '保存')
    expect(ctx.store().dataSource.list).toHaveLength(1)
    expect(ctx.store().dataSource.get('orders')?.label).toBe('订单信息')
  })

  it('rejects conflicting keys without changing either source and allows keeping the original key', async () => {
    const wrapper = mountDialog()
    ctx.store().dataSource.upsert({
      key: 'customer',
      label: '客户',
      schema: [],
    })
    const originalSources = JSON.stringify(ctx.store().dataSource.list)
    const form = wrapper.getComponent(DesignerForm)
    form.vm.$emit('update:modelValue', { key: ' customer ', label: '冲突' })
    await nextTick()
    await clickButton(wrapper, '保存')

    expect(wrapper.text()).toContain('已存在')
    expect(JSON.stringify(ctx.store().dataSource.list)).toBe(originalSources)

    form.vm.$emit('update:modelValue', { key: ' data ', label: '订单信息' })
    await nextTick()
    await clickButton(wrapper, '保存')
    expect(ctx.store().dataSource.list).toHaveLength(2)
    expect(ctx.store().dataSource.get('data')?.label).toBe('订单信息')
    expect(ctx.store().dataSource.get('customer')?.label).toBe('客户')
  })

  it('starts a clean draft and only validates an empty key after interaction', async () => {
    const wrapper = mountDialog()
    await clickButton(wrapper, '新建')
    expect(wrapper.text()).toContain('正在新建数据源')
    expect(wrapper.text()).not.toContain('键名不能为空')
    expect(ctx.store().dataSource.list).toHaveLength(1)

    await clickButton(wrapper, '创建')
    expect(wrapper.text()).toContain('键名不能为空')
    await clickButton(wrapper, '新建')
    expect(wrapper.text()).not.toContain('键名不能为空')

    const form = wrapper.getComponent(DesignerForm)
    form.vm.$emit('update:modelValue', { key: 'customer', label: '客户' })
    await nextTick()
    await clickButton(wrapper, '创建')
    expect(ctx.store().dataSource.has('customer')).toBe(true)
    expect(wrapper.get('[role="status"]').text()).toBe('数据源已保存')
    expect(ctx.store().ui.toasts.at(-1)?.text).toBe('数据源「客户」已创建')

    form.vm.$emit('update:modelValue', { key: 'customer', label: '客户信息' })
    await nextTick()
    expect(wrapper.get('[role="status"]').text()).toContain('有未保存的修改')
    await clickButton(wrapper, '保存')
    expect(ctx.store().dataSource.get('customer')?.label).toBe('客户信息')
    expect(wrapper.get('[role="status"]').text()).toBe('数据源已保存')
  })

  it('leaves the source intact on cancel and removes it only on confirmation', async () => {
    const wrapper = mountDialog()
    expect(wrapper.get('footer').text()).not.toContain('删除')
    await wrapper
      .get('button[aria-label="删除数据源「订单」"]')
      .trigger('click')
    expect(ctx.store().dataSource.has('data')).toBe(true)
    const confirmation = wrapper.findAllComponents(dialogStub)[1]
    expect(confirmation.text()).toContain('确定删除数据源「订单」吗')
    confirmation.vm.$emit('cancel')
    await nextTick()
    expect(ctx.store().dataSource.has('data')).toBe(true)

    await wrapper
      .get('button[aria-label="删除数据源「订单」"]')
      .trigger('click')
    wrapper.findAllComponents(dialogStub)[1].vm.$emit('confirm')
    await nextTick()
    expect(ctx.store().dataSource.has('data')).toBe(false)
    ctx.store().history.undo()
    expect(ctx.store().dataSource.has('data')).toBe(true)
  })

  it('only enables saving changed drafts and closes without applying edits', async () => {
    const wrapper = mountDialog()
    const saveButton = wrapper.findAll('button').find((button) => {
      return button.text() === '保存'
    })
    expect(saveButton?.attributes('disabled')).toBeDefined()

    wrapper
      .getComponent(DesignerForm)
      .vm.$emit('update:modelValue', { key: 'data', label: '未保存的名称' })
    await nextTick()
    expect(saveButton?.attributes('disabled')).toBeUndefined()
    expect(ctx.store().dataSource.get('data')?.label).toBe('订单')
    expect(wrapper.get('[role="status"]').text()).toContain('有未保存的修改')

    await clickButton(wrapper, '保存')
    expect(saveButton?.attributes('disabled')).toBeDefined()
    expect(ctx.store().dataSource.get('data')?.label).toBe('未保存的名称')

    wrapper
      .getComponent(DesignerForm)
      .vm.$emit('update:modelValue', { key: 'data', label: '关闭时的草稿' })
    await nextTick()
    await clickButton(wrapper, '关闭')
    expect(ctx.store().ui.activeDialog.name).not.toBe('datasource')
    expect(ctx.store().dataSource.get('data')?.label).toBe('未保存的名称')
  })

  it('targets the selected source and hides deletion for new drafts', async () => {
    const wrapper = mountDialog()
    ctx.store().dataSource.upsert({
      key: 'customer',
      label: '客户',
      schema: [],
    })
    await nextTick()
    const sourceButton = wrapper.findAll('button').find((button) => {
      return button.text().includes('客户')
    })
    await sourceButton?.trigger('click')
    await wrapper
      .get('button[aria-label="删除数据源「客户」"]')
      .trigger('click')
    const confirmation = wrapper.findAllComponents(dialogStub)[1]
    expect(confirmation.text()).toContain('确定删除数据源「客户」吗')
    confirmation.vm.$emit('confirm')
    await nextTick()
    expect(ctx.store().dataSource.has('customer')).toBe(false)
    expect(ctx.store().dataSource.has('data')).toBe(true)

    await clickButton(wrapper, '新建')
    expect(wrapper.find('button[aria-label^="删除数据源"]').exists()).toBe(
      false,
    )
  })

  it('takes users to the invalid sample instead of silently refusing to save', async () => {
    const wrapper = mountDialog()
    await clickButton(wrapper, '新建')
    wrapper
      .getComponent(DesignerForm)
      .vm.$emit('update:modelValue', { key: 'invalid' })
    await nextTick()
    await wrapper
      .getComponent({ name: 'DialogTabs' })
      .vm.$emit('update:modelValue', 'sample')
    await nextTick()
    await wrapper.get('textarea').setValue('{')
    await clickButton(wrapper, '创建')
    expect(wrapper.text()).toContain('示例数据不是合法 JSON，无法保存')
    expect(ctx.store().dataSource.has('invalid')).toBe(false)
  })
})

describe('schema tree editor', () => {
  it('edits nested fields without mutating props and preserves edits across operations', async () => {
    const fields: DataSourceField[] = [
      {
        children: [{ name: 'name', type: 'string' }],
        name: 'customer',
        type: 'object',
      },
    ]
    const wrapper = mount(SchemaTreeEditor, {
      props: {
        fields,
        'onUpdate:fields': (value: DataSourceField[]) => {
          void wrapper.setProps({ fields: value })
        },
      },
    })
    wrappers.push(wrapper)
    const inputs = wrapper.findAll('input[placeholder="字段名"]')
    expect(inputs).toHaveLength(2)
    await inputs[1].setValue('fullName')
    expect(fields[0].children?.[0].name).toBe('name')
    expect(wrapper.props('fields')[0].children?.[0].name).toBe('fullName')

    await wrapper.get('button[title="添加子字段"]').trigger('click')
    expect(wrapper.props('fields')[0].children).toHaveLength(2)
    expect(wrapper.props('fields')[0].children?.[0].name).toBe('fullName')
    await wrapper.findAll('button[title="删除字段"]')[2].trigger('click')
    expect(wrapper.props('fields')[0].children).toHaveLength(1)
  })
})
