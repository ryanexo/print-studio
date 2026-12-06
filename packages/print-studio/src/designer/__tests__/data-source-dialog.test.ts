import type { VueWrapper } from '@vue/test-utils'

import { mount } from '@vue/test-utils'
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'

import type { DataSourceField } from '../../core/types'

// @vitest-environment jsdom
import { registerBuiltinElements } from '../../elements'
import { installDomainCommands } from '../commands/domain-commands'
import SchemaTreeEditor from '../components/binding/schema-tree-editor.vue'
import DataSourceDialog from '../components/dialogs/data-source-dialog.vue'
import DesignerForm from '../components/forms/designer-form.vue'
import EmptyState from '../components/ui/empty-state.vue'
import { getEditorContext } from '../context/editor-context'
import { tdesignFormsPlugin } from '../plugins/tdesign-forms'

registerBuiltinElements()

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
let disposeCommands: () => void

beforeEach(() => {
  localStorage.clear()
  pinia = createPinia()
  setActivePinia(pinia)
  ctx.store().document.create()
  ctx.store().document.data.dataSources = []
  disposeForms = tdesignFormsPlugin.setup(ctx)
  disposeCommands = installDomainCommands(ctx)
})

afterEach(() => {
  wrappers.splice(0).forEach((wrapper) => wrapper.unmount())
  disposeForms?.()
  disposeCommands()
  disposePinia(pinia)
})

function mountDialog(withSource = true): VueWrapper {
  if (withSource) {
    ctx.store().dataSource.upsert({
      key: 'data',
      label: '订单',
      schema: [{ name: 'orderNo', type: 'string' }],
      type: 'object',
    })
  }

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
  it('renders the basic data source guidance with the shared hint style', () => {
    const wrapper = mountDialog()
    const hint = wrapper
      .findAll('[data-component="hint-text"]')
      .find((element) => {
        return element.text().includes('键名对应打印数据的顶层键')
      })

    expect(hint).toBeDefined()
    expect(hint?.classes()).toContain('t-alert--info')
    expect(hint?.find('.t-alert__close').exists()).toBe(false)
  })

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
      type: 'object',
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
      type: 'object',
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

  it('restores a dismissed alert only when the draft status changes', async () => {
    const wrapper = mountDialog()
    const dismissButton = 'button[aria-label="关闭状态提示"]'
    expect(wrapper.find(dismissButton).exists()).toBe(false)
    expect(wrapper.find('[role="status"]').exists()).toBe(false)

    const form = wrapper.getComponent(DesignerForm)
    form.vm.$emit('update:modelValue', { key: 'data', label: '修改后的订单' })
    await nextTick()
    expect(wrapper.get('[role="status"]').text()).toBe('有未保存的修改')

    await wrapper.get(dismissButton).trigger('click')
    form.vm.$emit('update:modelValue', { key: 'data', label: '订单详情' })
    await nextTick()
    expect(wrapper.find(dismissButton).exists()).toBe(false)

    await clickButton(wrapper, '保存')
    expect(wrapper.get('[role="status"]').text()).toBe('数据源已保存')
    form.vm.$emit('update:modelValue', { key: 'data', label: '临时修改' })
    await nextTick()
    form.vm.$emit('update:modelValue', { key: 'data', label: '订单详情' })
    await nextTick()
    expect(wrapper.find('[role="status"]').exists()).toBe(false)
  })

  it('shows a live draft in place of the empty list without saving it', async () => {
    const wrapper = mountDialog(false)
    expect(wrapper.getComponent(EmptyState).text()).toBe('暂无数据源')
    await clickButton(wrapper, '新建')
    expect(wrapper.findComponent(EmptyState).exists()).toBe(false)

    const draftItem = wrapper.get(
      '[data-test-part="data-source-manager__draft"]',
    )
    expect(draftItem.text()).toContain('未命名数据源')
    expect(draftItem.text()).toContain('草稿')
    wrapper.getComponent(DesignerForm).vm.$emit('update:modelValue', {
      key: 'customer',
      label: '客户',
      type: 'string',
    })
    await nextTick()
    expect(draftItem.text()).toContain('客户')
    expect(draftItem.text()).toContain('customer')
    expect(draftItem.text()).toContain('文本')
    expect(ctx.store().dataSource.list).toHaveLength(0)
  })

  it('keeps the draft visible while searching saved sources', async () => {
    const wrapper = mountDialog()
    await clickButton(wrapper, '新建')
    await wrapper
      .get('input[placeholder="搜索名称、键名或说明"]')
      .setValue('missing')

    expect(
      wrapper.find('[data-component="data-source-manager__source"]').exists(),
    ).toBe(false)
    expect(
      wrapper.get('[data-test-part="data-source-manager__draft"]').text(),
    ).toContain('草稿')
    expect(wrapper.getComponent(EmptyState).text()).toBe(
      '没有匹配的已保存数据源，请调整搜索条件',
    )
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

  it('only enables saving changed drafts and guards closing unsaved edits', async () => {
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
    expect(ctx.store().ui.activeDialog.name).toBe('datasource')
    await clickButton(wrapper, '继续编辑')
    expect(
      wrapper.getComponent(DesignerForm).props('modelValue'),
    ).toMatchObject({
      label: '关闭时的草稿',
    })
    await clickButton(wrapper, '关闭')
    await clickButton(wrapper, '放弃修改')
    expect(ctx.store().ui.activeDialog.name).not.toBe('datasource')
    expect(ctx.store().dataSource.get('data')?.label).toBe('未保存的名称')
  })

  it('targets the selected source and hides deletion for new drafts', async () => {
    const wrapper = mountDialog()
    ctx.store().dataSource.upsert({
      key: 'customer',
      label: '客户',
      schema: [],
      type: 'object',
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

  it('shows onboarding and no create action in the footer until creation starts', async () => {
    ctx.store().ui.openDialog('datasource')
    const wrapper = mount(DataSourceDialog, {
      global: { stubs: { BaseDialog: dialogStub } },
    })
    wrappers.push(wrapper)
    expect(wrapper.text()).toContain('让模板连接数据')
    expect(wrapper.get('footer').text()).toBe('关闭')
    await clickButton(wrapper, '新建数据源')
    expect(wrapper.get('footer').text()).toContain('创建')
    expect(wrapper.text()).toContain('正在新建数据源')
    expect(ctx.store().dataSource.list).toHaveLength(0)
  })

  it('filters the source list without changing the active draft', async () => {
    const wrapper = mountDialog()
    ctx.store().dataSource.upsert({
      key: 'customer',
      label: '客户',
      schema: [],
      type: 'object',
    })
    await nextTick()
    const search = wrapper.get('input[placeholder="搜索名称、键名或说明"]')
    await search.setValue('CUSTOMER')
    expect(
      wrapper.findAll('[data-component="data-source-manager__source"]'),
    ).toHaveLength(1)
    expect(
      wrapper.get('[data-component="data-source-manager__source"]').text(),
    ).toContain('客户')
    expect(
      wrapper.getComponent(DesignerForm).props('modelValue'),
    ).toMatchObject({ key: 'data' })
    await search.setValue('missing')
    expect(wrapper.text()).toContain('没有匹配的已保存数据源')
    await search.setValue('')
    expect(
      wrapper.findAll('[data-component="data-source-manager__source"]'),
    ).toHaveLength(2)
  })

  it('keeps the draft when saving before a transition fails validation', async () => {
    const wrapper = mountDialog()
    wrapper
      .getComponent(DesignerForm)
      .vm.$emit('update:modelValue', { key: '', label: '草稿' })
    await nextTick()
    await clickButton(wrapper, '新建')
    await clickButton(wrapper, '保存并继续')
    expect(wrapper.text()).toContain('键名不能为空')
    expect(
      wrapper.getComponent(DesignerForm).props('modelValue'),
    ).toMatchObject({ label: '草稿' })
    expect(ctx.store().dataSource.get('data')?.label).toBe('订单')
  })

  it('copies the saved result after saving a renamed draft and avoids key conflicts', async () => {
    const wrapper = mountDialog()
    ctx.store().dataSource.upsert({
      key: 'orders_copy',
      label: '已有副本',
      schema: [],
      type: 'object',
    })
    wrapper
      .getComponent(DesignerForm)
      .vm.$emit('update:modelValue', { key: 'orders', label: '新订单' })
    await nextTick()
    await clickButton(wrapper, '创建副本')
    await clickButton(wrapper, '保存并继续')
    expect(
      wrapper.getComponent(DesignerForm).props('modelValue'),
    ).toMatchObject({
      key: 'orders_copy1',
      label: '新订单 副本',
      type: 'object',
    })
    expect(ctx.store().dataSource.list).toHaveLength(2)
    await clickButton(wrapper, '创建')
    expect(ctx.store().dataSource.get('orders_copy1')?.schema).toEqual([
      { name: 'orderNo', type: 'string' },
    ])
    ctx.store().history.undo()
    expect(ctx.store().dataSource.has('orders_copy1')).toBe(false)
  })

  it('limits schema editing to object and array types and saves a scalar without fields', async () => {
    const wrapper = mountDialog()
    const form = wrapper.getComponent(DesignerForm)
    expect(wrapper.text()).toContain('编辑数据结构')

    const typeSelect = form.getComponent({ name: 'TSelect' })
    typeSelect.vm.$emit('update:modelValue', 'array')
    await nextTick()
    expect(wrapper.text()).toContain('编辑数据结构')

    typeSelect.vm.$emit('update:modelValue', 'number')
    await nextTick()
    expect(wrapper.text()).not.toContain('编辑数据结构')
    expect(wrapper.findComponent(SchemaTreeEditor).exists()).toBe(false)

    typeSelect.vm.$emit('update:modelValue', 'object')
    await nextTick()
    await clickButton(wrapper, '编辑数据结构')
    expect(wrapper.getComponent(SchemaTreeEditor).props('fields')).toEqual([
      { name: 'orderNo', type: 'string' },
    ])
    const tabs = wrapper.getComponent({ name: 'DialogTabs' })
    tabs.vm.$emit('update:modelValue', 'basic')
    await nextTick()
    wrapper
      .getComponent(DesignerForm)
      .getComponent({ name: 'TSelect' })
      .vm.$emit('update:modelValue', 'number')
    await nextTick()
    await clickButton(wrapper, '保存')
    expect(ctx.store().dataSource.get('data')).toMatchObject({ type: 'number' })
    expect(ctx.store().dataSource.get('data')).not.toHaveProperty('schema')
  })

  it('validates JSON, protects replacement and previews draft input', async () => {
    const wrapper = mountDialog()
    const tabs = wrapper.getComponent({ name: 'DialogTabs' })
    tabs.vm.$emit('update:modelValue', 'sample')
    await nextTick()
    await wrapper.get('textarea').setValue('{')
    await clickButton(wrapper, '校验 JSON')
    expect(wrapper.text()).toContain('JSON 解析失败')
    await wrapper.get('textarea').setValue('{"amount":12,"paid":true}')
    expect(wrapper.text()).not.toContain('JSON 解析失败')
    await clickButton(wrapper, '格式化')
    expect(wrapper.get('textarea').element.value).toBe(
      JSON.stringify({ amount: 12, paid: true }, null, 2),
    )
    expect(wrapper.text()).toContain('JSON 格式正确')
    await clickButton(wrapper, '从示例推断')
    expect(ctx.store().dataSource.get('data')?.schema).toEqual([
      { name: 'orderNo', type: 'string' },
    ])
    wrapper.findAllComponents(dialogStub)[1].vm.$emit('confirm')
    await nextTick()
    expect(wrapper.getComponent(SchemaTreeEditor).props('fields')).toEqual([
      { children: undefined, name: 'amount', type: 'number' },
      { children: undefined, name: 'paid', type: 'boolean' },
    ])
    tabs.vm.$emit('update:modelValue', 'preview')
    await nextTick()
    expect(wrapper.get('pre').text()).toBe(
      JSON.stringify({ data: { amount: 12, paid: true } }, null, 2),
    )
    expect(wrapper.text()).toContain('data.amount')
    expect(ctx.store().dataSource.get('data')?.schema).toHaveLength(1)
  })

  it('generates sample data from fields only after confirming replacement', async () => {
    const wrapper = mountDialog()
    wrapper
      .getComponent({ name: 'DialogTabs' })
      .vm.$emit('update:modelValue', 'sample')
    await nextTick()
    await wrapper.get('textarea').setValue('null')
    await clickButton(wrapper, '生成示例数据')
    expect(wrapper.get('textarea').element.value).toBe('null')
    wrapper.findAllComponents(dialogStub)[1].vm.$emit('cancel')
    await nextTick()
    expect(wrapper.get('textarea').element.value).toBe('null')
    await clickButton(wrapper, '生成示例数据')
    wrapper.findAllComponents(dialogStub)[1].vm.$emit('confirm')
    await nextTick()
    expect(JSON.parse(wrapper.get('textarea').element.value)).toHaveProperty(
      'orderNo',
    )
    expect(wrapper.text()).toContain('已生成示例数据')
    expect(ctx.store().dataSource.get('data')?.sampleData).toBeUndefined()
  })
})

describe('schema tree editor', () => {
  it.each(['字段名', '显示名称（可选）'])(
    'retains the focused %s input through consecutive nested field edits',
    async (placeholder) => {
      const wrapper = mount(SchemaTreeEditor, {
        attachTo: document.body,
        props: {
          fields: [
            {
              children: [{ label: '', name: '', type: 'string' }],
              name: 'customer',
              type: 'object',
            },
          ],
          'onUpdate:fields': (fields: DataSourceField[]) => {
            void wrapper.setProps({ fields })
          },
        },
      })
      wrappers.push(wrapper)
      const input = wrapper.findAll(`input[placeholder="${placeholder}"]`)[1]
      const element = input.element as HTMLInputElement
      element.focus()
      for (const value of ['a', 'ab', 'abc']) {
        await input.setValue(value)
        await nextTick()
        expect(document.activeElement).toBe(element)
        expect(
          wrapper.findAll(`input[placeholder="${placeholder}"]`)[1].element,
        ).toBe(element)
        expect(element.value).toBe(value)
      }
      const property = placeholder === '字段名' ? 'name' : 'label'
      expect(wrapper.props('fields')[0].children?.[0][property]).toBe('abc')
    },
  )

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
