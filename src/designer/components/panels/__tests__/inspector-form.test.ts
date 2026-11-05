import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'

import type { ElementNode } from '@/core/types'

import { registerSFormComponent } from '@/components/s-form'
import { registerBuiltinElements } from '@/elements'

import FieldColor from '../../fields/field-color.vue'
import FieldTable from '../../fields/field-table.vue'
import InspectorForm from '../inspector-form.vue'

// 编辑器 store 初始化依赖元素注册表（seed 文档创建）
registerBuiltinElements()

// inspector-form 的 table 映射依赖 tableField 注册；color 映射依赖 colorField
registerSFormComponent('tableField', FieldTable, { override: true })
registerSFormComponent('colorField', FieldColor, { override: true })

function createNode(): ElementNode {
  return {
    height: 40,
    id: 'node-1',
    name: 'test',
    opacity: 1,
    pageId: 'page-1',
    props: { borderWidth: 0.2, fontSize: 9 },
    rotation: 0,
    type: 'rect',
    width: 120,
    x: 10,
    y: 10,
  } as unknown as ElementNode
}

const mountForm = (node: ElementNode) =>
  mount(InspectorForm, {
    props: {
      fields: [
        {
          key: 'borderWidth',
          label: '边框宽度',
          max: 3,
          min: 0.1,
          step: 0.05,
          type: 'number',
          unit: 'mm',
        },
      ],
      node,
    },
  })

describe('inspector-form', () => {
  it('控件 blur 触发 commit（历史粒度锚点）', async () => {
    setActivePinia(createPinia())
    const node = createNode()
    const wrapper = mountForm(node)

    const inputNumber = wrapper.findComponent({ name: 'TInputNumber' })
    expect(inputNumber.exists()).toBe(true)

    // 值经 update:modelValue 写回 node（逐键，不 commit）
    await inputNumber.vm.$emit('update:modelValue', 5)
    expect(node.props.borderWidth).toBe(5)
    expect(wrapper.emitted('commit')).toBeUndefined()

    // blur → FieldRenderer 包装的 onBlur → commit
    const onBlur = inputNumber.props('onBlur') as () => void
    expect(typeof onBlur).toBe('function')
    onBlur()
    expect(wrapper.emitted('commit')).toHaveLength(1)
  })

  it('选中切换时 flush 未提交的改动（防御 blur 丢失）', async () => {
    setActivePinia(createPinia())
    const node = createNode()
    const wrapper = mountForm(node)

    const inputNumber = wrapper.findComponent({ name: 'TInputNumber' })
    await inputNumber.vm.$emit('update:modelValue', 5)
    expect(wrapper.emitted('commit')).toBeUndefined()

    // 未 blur 直接切换选中节点：应补发 commit
    const nextNode = createNode()
    nextNode.id = 'node-2'
    await wrapper.setProps({ node: nextNode })
    expect(wrapper.emitted('commit')).toHaveLength(1)
  })

  it('已 commit 的改动切换选中不再补发（防撤销栈污染）', async () => {
    setActivePinia(createPinia())
    const node = createNode()
    const wrapper = mountForm(node)

    const inputNumber = wrapper.findComponent({ name: 'TInputNumber' })
    await inputNumber.vm.$emit('update:modelValue', 5)
    const onBlur = inputNumber.props('onBlur') as () => void
    onBlur()
    expect(wrapper.emitted('commit')).toHaveLength(1)

    const nextNode = createNode()
    nextNode.id = 'node-2'
    await wrapper.setProps({ node: nextNode })
    expect(wrapper.emitted('commit')).toHaveLength(1)
  })

  it('点驱动元素 rotation 读侧取派生方向角，写侧同步顶点', async () => {
    setActivePinia(createPinia())
    const node = createNode()
    node.type = 'line'
    ;(node as unknown as Record<string, unknown>).points = [
      { x: 10, y: 10 },
      { x: 110, y: 10 },
    ]

    const wrapper = mount(InspectorForm, {
      props: {
        fields: [
          { key: 'rotation', label: '旋转', step: 1, type: 'number', unit: '°' },
        ],
        node,
      },
    })

    // 读侧：水平向右线的派生方向角为 0
    expect(node.rotation).toBe(0)

    const inputNumber = wrapper.findComponent({ name: 'TInputNumber' })
    await inputNumber.vm.$emit('update:modelValue', 90)

    // 写侧：顶点旋转 90°（顺时针），派生角生效、node.rotation 恒 0
    expect(node.rotation).toBe(0)
    const points = (node as unknown as { points: Array<{ x: number; y: number }> })
      .points
    expect(points[1].y).toBeGreaterThan(points[0].y)
    expect(points[0].x).toBeCloseTo(points[1].x, 0)
  })

  it('点驱动元素长度编辑沿方向落到录入值（斜线不散架）', async () => {
    setActivePinia(createPinia())
    const node = createNode()
    node.type = 'line'
    ;(node as unknown as Record<string, unknown>).points = [
      { x: 10, y: 10 },
      { x: 20, y: 20 },
    ]

    const wrapper = mount(InspectorForm, {
      props: {
        fields: [
          { key: 'width', label: '长度', min: 1, step: 0.5, type: 'number', unit: 'mm' },
        ],
        node,
      },
    })

    const inputNumber = wrapper.findComponent({ name: 'TInputNumber' })
    await inputNumber.vm.$emit('update:modelValue', 20)

    const points = (node as unknown as { points: Array<{ x: number; y: number }> })
      .points
    const length = Math.hypot(points[1].x - points[0].x, points[1].y - points[0].y)
    expect(length).toBeCloseTo(20, 2)
    // 首点不动
    expect(points[0].x).toBe(10)
    expect(points[0].y).toBe(10)
  })

  it('schema 不依赖 node.props：属性写入不触发 schema 重建', async () => {
    setActivePinia(createPinia())
    const node = createNode()
    const wrapper = mountForm(node)

    const inputNumber = wrapper.findComponent({ name: 'TInputNumber' })
    await inputNumber.vm.$emit('update:modelValue', 5)

    // 重挂会让 TInputNumber 实例更换；此处断言仍为同一实例
    const again = wrapper.findComponent({ name: 'TInputNumber' })
    expect(again.vm.$.uid).toBe(inputNumber.vm.$.uid)
  })

  it('table 字段映射不读 node.props（防 schema 重建回归）', () => {
    setActivePinia(createPinia())
    const node = createNode()
    node.type = 'table'
    ;(node.props as Record<string, unknown>).columns = []
    const wrapper = mount(InspectorForm, {
      props: {
        fields: [
          { key: 'columns', label: '列定义', tableMode: 'columns', type: 'table' },
        ],
        node,
      },
    })

    const tableField = wrapper.findComponent({ name: 'FieldTable' })
    expect(tableField.exists()).toBe(true)
    // 写入任意 props 键后 tableField 实例不变（无重挂）
    node.props.borderWidth = 1
    const again = wrapper.findComponent({ name: 'FieldTable' })
    expect(again.vm.$.uid).toBe(tableField.vm.$.uid)
  })
})
