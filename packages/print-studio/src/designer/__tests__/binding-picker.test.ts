import type { VueWrapper } from '@vue/test-utils'

import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { nextTick } from 'vue'

import type { DataSource } from '../../core/types'

import {
  createDataContext,
  resolveTemplateString,
  WarningCollector,
} from '../../core/data-context'
// @vitest-environment jsdom
import { registerBuiltinElements } from '../../elements'
import BindingPicker from '../components/binding/binding-picker.vue'
import { bindingPresets } from '../components/binding/binding-presets'
import FieldTree from '../components/binding/field-tree.vue'

registerBuiltinElements()

const wrappers: VueWrapper[] = []
const sources: DataSource[] = [
  {
    key: 'orders',
    label: '订单',
    sampleData: [{ amount: 1234.5, customer: { name: 'Alice' } }],
    schema: [
      { label: '金额', name: 'amount', type: 'number' },
      {
        children: [{ label: '客户名称', name: 'name', type: 'string' }],
        name: 'customer',
        type: 'object',
      },
    ],
    type: 'array',
  },
]

function mountPicker(props: Record<string, unknown> = {}): VueWrapper {
  const wrapper = mount(BindingPicker, {
    global: { stubs: { BaseDialog: { template: '<div><slot /></div>' } } },
    props: { sources, ...props },
  })
  wrappers.push(wrapper)
  return wrapper
}

async function clickButton(wrapper: VueWrapper, label: string): Promise<void> {
  const button = wrapper.findAll('button').find((candidate) => {
    return candidate.text() === label
  })
  if (!button) {
    throw new Error(`Missing button: ${label}`)
  }
  await button.trigger('click')
  await nextTick()
}

afterEach(() => {
  wrappers.splice(0).forEach((wrapper) => {
    wrapper.unmount()
  })
})

describe('binding picker', () => {
  it('filters data sources by description without changing the active selection', async () => {
    const wrapper = mountPicker({
      sources: [
        {
          description: '订单明细',
          key: 'orders',
          label: '订单',
          type: 'array',
        },
        {
          description: '核算信息',
          key: 'company',
          label: '单位',
          type: 'object',
        },
      ],
    })
    await wrapper.get('input[placeholder="搜索数据源"]').setValue('核算信息')
    expect(
      wrapper.findAll('[data-component="binding-picker__source"]'),
    ).toHaveLength(1)
    expect(
      wrapper.get('[data-component="binding-picker__source"]').text(),
    ).toContain('单位')
    expect(
      wrapper.get('[data-component="binding-picker__overview"]').text(),
    ).toContain('订单')
    await wrapper.get('input[placeholder="搜索数据源"]').setValue('不存在')
    expect(wrapper.text()).toContain('没有匹配的数据源')
  })

  it('shows one actionable empty state when no collection sources exist', () => {
    const wrapper = mountPicker({ mode: 'collection', sources: [] })
    expect(
      wrapper.find('[data-component="binding-picker__source"]').exists(),
    ).toBe(false)
    expect(
      wrapper.get('[data-component="binding-picker__fields"]').text(),
    ).toContain('暂无数据源，请在「数据源管理」中创建。')
    expect(wrapper.text().match(/暂无数据源/g)).toHaveLength(1)
    expect(
      wrapper.find('[data-test-part="binding-picker__search"]').exists(),
    ).toBe(false)
    expect(
      wrapper.find('[data-test-part="binding-picker__source-search"]').exists(),
    ).toBe(false)
  })

  it('keeps document variables available with a single data source heading', () => {
    const wrapper = mountPicker({ sources: [] })
    expect(
      wrapper
        .get('[data-component="binding-picker__sources"]')
        .text()
        .match(/数据源/g),
    ).toHaveLength(1)
    expect(
      wrapper.findAll('[data-component="binding-picker__variable"]').length,
    ).toBeGreaterThan(0)
    expect(wrapper.text().match(/暂无数据源/g)).toHaveLength(1)
  })

  it('only generates expressions from fields and preset options, with a live sample preview', async () => {
    const wrapper = mountPicker()
    expect(wrapper.findAll('input')).toHaveLength(3)
    expect(
      wrapper.get('[data-component="binding-picker__expression"]').element
        .tagName,
    ).toBe('CODE')
    wrapper
      .getComponent(FieldTree)
      .vm.$emit('select', 'orders[0].amount', sources[0].schema?.[0])
    await nextTick()
    wrapper.getComponent({ name: 'TSelect' }).vm.$emit('change', 'cny')
    await nextTick()
    expect(
      wrapper.get('[data-component="binding-picker__expression"]').text(),
    ).toBe('orders[0].amount | currency:¥:2')
    expect(wrapper.get('output').text()).toBe('¥1,234.50')
    await clickButton(wrapper, '应用')
    expect(wrapper.emitted('apply')?.[0]).toEqual([
      'orders[0].amount | currency:¥:2',
      'replace',
    ])
  })

  it('restores root array paths and supported presets', () => {
    const wrapper = mountPicker({
      initialPath: 'orders[0].amount | thousand:2',
    })
    expect(wrapper.get('output').text()).toBe('1,234.50')
    expect(wrapper.getComponent({ name: 'TSelect' }).props('modelValue')).toBe(
      'thousand',
    )
    expect(
      wrapper.findAll('[data-test-part="field-tree__row"]').some((row) => {
        return row.attributes('title') === 'orders[0].amount'
      }),
    ).toBe(true)
  })

  it('binds a scalar source directly by key', async () => {
    const wrapper = mountPicker({
      sources: [
        { key: 'code', label: 'Code', sampleData: 'A-1', type: 'string' },
      ],
    })
    await wrapper.get('button[title="code"]').trigger('click')
    expect(wrapper.get('output').text()).toBe('A-1')
    await clickButton(wrapper, '应用')
    expect(wrapper.emitted('apply')?.[0]).toEqual(['code', 'replace'])
  })

  it('selects document variables without requiring a data source', async () => {
    const wrapper = mountPicker({ sources: [] })
    await clickButton(wrapper, '输出时间')
    expect(
      wrapper.get('[data-component="binding-picker__expression"]').text(),
    ).toBe('$document.now | date:yyyy-MM-dd HH:mm:ss')
    await clickButton(wrapper, '应用')
    expect(wrapper.emitted('apply')?.[0]).toEqual([
      '$document.now | date:yyyy-MM-dd HH:mm:ss',
      'replace',
    ])
  })

  it('ignores unsupported preset values', async () => {
    const wrapper = mountPicker({ initialPath: 'orders[0].amount' })
    wrapper.getComponent({ name: 'TSelect' }).vm.$emit('change', 'missing')
    await nextTick()
    expect(
      wrapper.get('[data-component="binding-picker__expression"]').text(),
    ).toBe('orders[0].amount')
  })

  it('blocks unknown existing formats until a preset is selected', async () => {
    const wrapper = mountPicker({ initialPath: 'orders[0].amount | missing:2' })
    expect(wrapper.text()).toContain('现有格式不在预设中')
    await clickButton(wrapper, '应用')
    expect(wrapper.emitted('apply')).toBeUndefined()
    wrapper.getComponent({ name: 'TSelect' }).vm.$emit('change', 'original')
    await nextTick()
    await clickButton(wrapper, '应用')
    expect(wrapper.emitted('apply')?.[0]).toEqual([
      'orders[0].amount',
      'replace',
    ])
  })

  it('never submits a missing initial field', async () => {
    const wrapper = mountPicker({ initialPath: 'orders[0].missing' })
    await clickButton(wrapper, '应用')
    expect(wrapper.emitted('apply')).toBeUndefined()
  })

  it('keeps relative bindings as paths and previews the first item', async () => {
    const wrapper = mountPicker({
      initialPath: 'amount',
      relativeTo: 'orders',
      sources: [...sources, { key: 'other', label: 'Other', type: 'object' }],
    })
    expect(
      wrapper.findAll('[data-component="binding-picker__source"]'),
    ).toHaveLength(1)
    expect(wrapper.findComponent({ name: 'TSelect' }).exists()).toBe(false)
    expect(wrapper.get('output').text()).toBe('1234.5')
    expect(
      wrapper.get('[data-component="binding-picker__preview"]').text(),
    ).toContain('第 1 项示例数据')
    await clickButton(wrapper, '应用')
    expect(wrapper.emitted('apply')?.[0]).toEqual(['amount', 'replace'])
  })

  it('keeps nested array indexes in paths relative to the current item', async () => {
    const wrapper = mountPicker({
      relativeTo: 'orders',
      sources: [
        {
          key: 'orders',
          label: '订单',
          sampleData: [{ lines: [{ amount: 42 }] }],
          schema: [
            {
              children: [{ name: 'amount', type: 'number' }],
              name: 'lines',
              type: 'array',
            },
          ],
          type: 'array',
        },
      ],
    })
    await wrapper.get('button[title="lines"]').trigger('click')
    await wrapper.get('button[title="lines[0].amount"]').trigger('click')
    expect(wrapper.get('output').text()).toBe('42')
    await clickButton(wrapper, '应用')
    expect(wrapper.emitted('apply')?.[0]).toEqual([
      'lines[0].amount',
      'replace',
    ])
  })

  it('selects an array source directly and rejects incompatible sources without retaining an old selection', async () => {
    const wrapper = mountPicker({
      mode: 'collection',
      sources: [
        {
          key: 'company',
          label: '核算单位',
          schema: [{ name: 'name', type: 'string' }],
          type: 'object',
        },
        ...sources,
      ],
    })
    await wrapper
      .findAll('[data-component="binding-picker__source"]')[1]
      .trigger('click')
    expect(
      wrapper.get('[data-component="binding-picker__expression"]').text(),
    ).toBe('orders')
    expect(wrapper.get('output').text()).toBe('数组 · 1 项')
    expect(wrapper.emitted('apply')).toBeUndefined()
    await wrapper
      .findAll('[data-component="binding-picker__source"]')[0]
      .trigger('click')
    expect(wrapper.get('[role="alert"]').text()).toContain(
      '「核算单位」不是数组',
    )
    expect(
      wrapper.get('[data-component="binding-picker__expression"]').text(),
    ).toBe('—')
    expect(wrapper.get('#replace').attributes('disabled')).toBeDefined()
    expect(wrapper.emitted('apply')).toBeUndefined()
    await wrapper
      .findAll('[data-component="binding-picker__source"]')[1]
      .trigger('click')
    await clickButton(wrapper, '应用')
    expect(wrapper.emitted('apply')?.[0]).toEqual(['orders', 'replace'])
  })

  it('can immediately apply the default array source without a field schema', async () => {
    const wrapper = mountPicker({
      mode: 'collection',
      sources: [{ key: 'items', label: '明细', type: 'array' }],
    })
    expect(
      wrapper.find('[data-test-part="binding-picker__search"]').exists(),
    ).toBe(false)
    expect(wrapper.get('#replace').attributes('disabled')).toBeUndefined()
    await clickButton(wrapper, '应用')
    expect(wrapper.emitted('apply')?.[0]).toEqual(['items', 'replace'])
  })

  it('allows choosing an array field within an object source', async () => {
    const wrapper = mountPicker({
      mode: 'collection',
      sources: [
        {
          key: 'order',
          label: '订单',
          schema: [{ label: '明细', name: 'items', type: 'array' }],
          type: 'object',
        },
      ],
    })
    expect(wrapper.get('#replace').attributes('disabled')).toBeDefined()
    await wrapper
      .get('[data-component="binding-picker__source"]')
      .trigger('click')
    expect(wrapper.text()).toContain('可在中间的字段列表中选择数组字段')
    await wrapper.get('button[title="order.items"]').trigger('click')
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    await clickButton(wrapper, '应用')
    expect(wrapper.emitted('apply')?.[0]).toEqual(['order.items', 'replace'])
  })

  it('retains append and replacement confirmation behavior', async () => {
    const wrapper = mountPicker({
      appendable: true,
      currentContent: '旧内容',
      initialPath: 'orders[0].amount',
    })
    await clickButton(wrapper, '替换')
    expect(wrapper.emitted('apply')).toBeUndefined()
    const picker = wrapper.get('[data-test-part="binding-picker"]')
    expect(picker.element.firstElementChild).toBe(
      wrapper.get('[data-test-part="binding-picker__confirmation"]').element,
    )
    expect(wrapper.get('[role="alert"]').text()).toContain('旧内容')
    await clickButton(wrapper, '取消')
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    await clickButton(wrapper, '替换')
    await clickButton(wrapper, '确认替换')
    expect(wrapper.emitted('apply')?.[0]).toEqual([
      'orders[0].amount',
      'replace',
    ])
    const append = mountPicker({
      appendable: true,
      currentContent: '旧内容',
      initialPath: 'orders[0].amount',
    })
    await clickButton(append, '追加')
    expect(append.emitted('apply')?.[0]).toEqual(['orders[0].amount', 'append'])
  })

  it('searches nested labels and opens matching branches', async () => {
    const wrapper = mountPicker()
    await wrapper.get('input[placeholder="搜索字段名称"]').setValue('客户名称')
    expect(
      wrapper.findAll('[data-test-part="field-tree__row"]').some((row) => {
        return row.text().includes('客户名称')
      }),
    ).toBe(true)
    expect(
      wrapper.findAll('[data-test-part="field-tree__row"]').some((row) => {
        return row.text().includes('金额')
      }),
    ).toBe(false)
    await wrapper.get('input[placeholder="搜索字段名称"]').setValue('不存在')
    expect(wrapper.text()).toContain('没有匹配的字段')
  })

  it('only offers formatters supported by the shared runtime', () => {
    const warnings = new WarningCollector()
    for (const preset of bindingPresets) {
      const suffix = preset.expression ? ` | ${preset.expression}` : ''
      resolveTemplateString(
        `{{ value${suffix} }}`,
        createDataContext({ value: 1234.5 }),
        warnings,
      )
    }
    expect(warnings.list()).toEqual([])
  })

  it('bounds huge text before formatting without changing the submitted expression', async () => {
    const text = 'a'.repeat(1_000_000)
    const wrapper = mountPicker({
      initialPath: 'data.text | upper',
      sources: [
        {
          key: 'data',
          label: 'Data',
          sampleData: { text },
          schema: [{ name: 'text', type: 'string' }],
          type: 'object',
        },
      ],
    })
    expect(wrapper.get('output').text()).toBe(`${'a'.repeat(200)}…`)
    const preview = wrapper.get('[data-component="binding-picker__preview"]')
    expect(preview.text()).toContain(
      '仅显示部分内容，完整内容共 1000000 个字符',
    )
    expect(preview.text()).toContain('已跳过预览格式化')
    expect(preview.find('[title]').exists()).toBe(false)
    expect(wrapper.html()).not.toContain(text)
    await clickButton(wrapper, '应用')
    expect(wrapper.emitted('apply')?.[0]).toEqual([
      'data.text | upper',
      'replace',
    ])
  })

  it.each([
    [undefined, '无示例数据'],
    [null, 'null'],
    ['', '空字符串'],
    [false, 'false'],
    [0, '0'],
  ])('distinguishes missing and empty sample values: %s', (value, display) => {
    const wrapper = mountPicker({
      initialPath: 'data.value',
      sources: [
        {
          key: 'data',
          label: 'Data',
          sampleData: { value },
          schema: [{ name: 'value', type: 'string' }],
          type: 'object',
        },
      ],
    })
    expect(wrapper.get('output').text()).toBe(display)
  })

  it('summarizes mismatched cyclic objects without serializing or formatting', () => {
    const value: Record<string, unknown> = {}
    value.self = value
    const wrapper = mountPicker({
      initialPath: 'data.value | upper',
      sources: [
        {
          key: 'data',
          label: 'Data',
          sampleData: { value },
          schema: [{ name: 'value', type: 'string' }],
          type: 'object',
        },
      ],
    })
    expect(wrapper.get('output').text()).toBe('对象')
    expect(wrapper.text()).toContain('实际类型与字段声明不匹配')
    expect(wrapper.text()).toContain('已跳过预览格式化')
  })

  it('shows empty collections without falling back to unrelated root fields', () => {
    const collection = mountPicker({
      initialPath: 'orders',
      mode: 'collection',
      sources: [{ ...sources[0], sampleData: [] }],
    })
    expect(collection.get('output').text()).toBe('空数组')
    const relative = mountPicker({
      initialPath: 'amount',
      relativeTo: 'orders',
      sources: [
        { ...sources[0], sampleData: [] },
        { key: 'amount', label: 'Other', sampleData: 999, type: 'number' },
      ],
    })
    expect(relative.get('output').text()).toBe('无示例数据')
    expect(
      relative.get('[data-component="binding-picker__preview"]').text(),
    ).not.toContain('第 1 项示例数据')
  })

  it('keeps ordinary date formatting consistent with the shared runtime', () => {
    const wrapper = mountPicker({
      initialPath: 'data.date | date:yyyy/MM/dd',
      sources: [
        {
          key: 'data',
          label: 'Data',
          sampleData: { date: '2026-11-07' },
          schema: [{ name: 'date', type: 'date' }],
          type: 'object',
        },
      ],
    })
    expect(wrapper.get('output').text()).toBe('2026/11/07')
  })
})
