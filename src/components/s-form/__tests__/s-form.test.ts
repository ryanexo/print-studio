// @vitest-environment jsdom
/* 测试文件按场景定义多个桩组件（控件 / 布局 / adapter），属测试桩件的标准组织方式 */

import type { PropType } from 'vue'

import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'

import type { SFormAdapter } from '../adapter'
import type {
  DeclareSFormComponent,
  SFormControlProps,
  SFormInstance,
  SFormLayoutItem,
  SFormSchema,
  SFormSchemaNode,
  SFormValues,
} from '../types'

import { setSFormAdapter, tdesignSFormAdapter } from '../adapter'
import { resetSFormDiagnostics, setSFormDiagnostics } from '../diagnostics'
import { registerSFormComponent, registerSFormLayout, SForm } from '../index'

declare module '../types' {
  interface SFormComponentRegistry extends DeclareSFormComponent<
    'stubText',
    SFormControlProps
  > {}

  interface SFormLayoutRegistry {
    'test-reveal': {
      container: Record<string, unknown>
      item: Record<string, unknown>
    }
  }
}

/* ---------------- 测试专用桩件：控件 / 布局 / adapter ---------------- */

const StubText = defineComponent({
  emits: ['update:modelValue'],
  name: 'StubText',
  props: {
    modelValue: {
      default: undefined,
      type: null as unknown as PropType<unknown>,
    },
  },
  setup(props, { emit }) {
    return () =>
      h('input', {
        class: 'stub-text',
        onInput: (event: Event) => {
          const target = event.target as HTMLInputElement
          emit('update:modelValue', target.value)
        },
        value: props.modelValue == null ? '' : String(props.modelValue),
      })
  },
})

/**
 * 记录型测试布局：reveal 调用序列推入模块级数组，供断言委托链路
 */
const revealCalls: string[] = []

const TestLayout = defineComponent({
  name: 'TestLayout',
  props: {
    items: { default: () => [], type: Array as PropType<SFormLayoutItem[]> },
  },
  setup(props, { expose }) {
    function reveal(field: string): boolean {
      revealCalls.push(field)
      return true
    }
    expose({ reveal })
    return () =>
      h(
        'div',
        { class: 'test-layout' },
        props.items.filter((item) => item.visible).map((item) => item.render()),
      )
  },
})

const testAdapter: SFormAdapter = {
  clearValidate() {},
  form: defineComponent({
    name: 'StubForm',
    setup(_, { expose, slots }) {
      function clearValidate(): void {}
      expose({ clearValidate })
      return () => h('form', { class: 'stub-form' }, slots.default?.())
    },
  }),
  formBindings(values, props) {
    return { ...props, data: values }
  },
  formItem: defineComponent({
    name: 'StubFormItem',
    props: {
      label: { default: undefined, type: String },
      name: { default: undefined, type: String },
    },
    setup(props, { slots }) {
      return () =>
        h(
          'div',
          { class: 'stub-form-item', 'data-sform-field': props.name },
          slots.default?.(),
        )
    },
  }),
  itemBindings(input, props) {
    return {
      ...props,
      label: input.label ?? props.label,
      name: input.field,
    }
  },
  async validateField() {
    return []
  },
}

registerSFormComponent('stubText', StubText)
registerSFormLayout('test-reveal', TestLayout)

/* ---------------- 测试环境装配 ---------------- */

let errorMessages: string[]
let warningMessages: string[]

function mountForm(schema: SFormSchema, extraProps: SFormValues = {}) {
  return mount(SForm, {
    props: {
      layout: 'test-reveal',
      modelValue: {},
      schema,
      ...extraProps,
    },
  })
}

function getInstance(wrapper: ReturnType<typeof mountForm>): SFormInstance {
  return wrapper.vm as unknown as SFormInstance
}

describe('SForm modelValue 同步（受控语义）', () => {
  beforeEach(() => {
    errorMessages = []
    warningMessages = []
    setSFormDiagnostics({
      error(message) {
        errorMessages.push(message)
      },
      warn(message) {
        warningMessages.push(message)
      },
    })
    setSFormAdapter(testAdapter)
    revealCalls.length = 0
  })

  it('外部 modelValue 新增与删除的 key 都整体对齐进内部', async () => {
    const wrapper = mountForm([
      { field: 'name', type: 'stubText' },
      { field: 'age', type: 'stubText' },
    ])
    const instance = getInstance(wrapper)

    await wrapper.setProps({ modelValue: { age: 1, name: 'a' } })
    expect(instance.getValues()).toEqual({ age: 1, name: 'a' })

    // 外部删除 key → 内部同步删除（整体重置场景）
    await wrapper.setProps({ modelValue: { name: 'b' } })
    expect(instance.getValues()).toEqual({ name: 'b' })

    await wrapper.setProps({ modelValue: {} })
    expect(instance.getValues()).toEqual({})
  })

  it('getValues 返回与内部状态断开引用的深拷贝', () => {
    const wrapper = mountForm([
      { defaultValue: { level: 1 }, field: 'meta', type: 'stubText' },
    ])
    const instance = getInstance(wrapper)

    const snapshot = instance.getValues()
    ;(snapshot.meta as SFormValues).level = 999
    expect(instance.getValues()).toEqual({ meta: { level: 1 } })
  })

  it('update:modelValue 的 payload 与内部状态断开引用', () => {
    const wrapper = mountForm([
      { defaultValue: { level: 1 }, field: 'meta', type: 'stubText' },
    ])

    const payload = wrapper.emitted('update:modelValue')?.at(-1)?.[0]
    ;(payload as SFormValues).meta = { level: 999 }

    expect(getInstance(wrapper).getValues()).toEqual({ meta: { level: 1 } })
  })

  it('控件输入经上下文写回内部状态', async () => {
    const wrapper = mountForm([{ field: 'name', type: 'stubText' }])
    await wrapper.find('input').setValue('typed')
    await nextTick()

    expect(getInstance(wrapper).getValues()).toEqual({ name: 'typed' })
  })

  it('setFieldValue 支持 dot-path 写入嵌套值', () => {
    const wrapper = mountForm([{ field: 'detail.city', type: 'stubText' }])
    getInstance(wrapper).setFieldValue('detail.city', 'hz')

    expect(getInstance(wrapper).getValues()).toEqual({
      detail: { city: 'hz' },
    })
  })

  it('schema 替换后补充嵌套默认值且保留已有字段值', async () => {
    const wrapper = mountForm([
      { defaultValue: 'initial', field: 'name', type: 'stubText' },
    ])
    const instance = getInstance(wrapper)
    instance.setFieldValue('name', 'edited')

    await wrapper.setProps({
      schema: [
        {
          group: {
            children: [
              { defaultValue: 'replacement', field: 'name', type: 'stubText' },
              { defaultValue: 'hz', field: 'detail.city', type: 'stubText' },
            ],
            layout: 'test-reveal',
          },
          id: 'details',
        },
      ],
    })

    expect(instance.getValues()).toEqual({
      detail: { city: 'hz' },
      name: 'edited',
    })
  })

  it('自定义字段 id 不改变布局使用的字段路径', () => {
    const wrapper = mountForm([
      { field: 'name', id: 'custom-id', type: 'stubText' },
    ])
    getInstance(wrapper).revealField('name')

    expect(revealCalls).toEqual(['name'])
    expect(wrapper.find('[data-sform-field="name"]').exists()).toBe(true)
  })
})

describe('SForm 隐藏字段值剔除（omitHiddenValues）', () => {
  beforeEach(() => {
    errorMessages = []
    warningMessages = []
    setSFormDiagnostics({
      error(message) {
        errorMessages.push(message)
      },
      warn(message) {
        warningMessages.push(message)
      },
    })
    setSFormAdapter(testAdapter)
  })

  const hiddenSchema: SFormSchema = [
    { defaultValue: 'n', field: 'name', type: 'stubText' },
    { defaultValue: 's', field: 'secret', hidden: true, type: 'stubText' },
    {
      group: {
        children: [
          { defaultValue: 'x', field: 'extra.note', type: 'stubText' },
        ],
      },
      hidden: ({ values }) => values.name === 'n',
      id: 'extra',
    },
    {
      defaultValue: 'hz',
      field: 'detail.city',
      hidden: ({ values }) => values.name === 'n',
      type: 'stubText',
    },
    { defaultValue: '001', field: 'detail.code', type: 'stubText' },
  ]

  it('默认（false）隐藏字段值保留输出', () => {
    const instance = getInstance(mountForm(hiddenSchema))
    expect(instance.getValues()).toEqual({
      detail: { city: 'hz', code: '001' },
      extra: { note: 'x' },
      name: 'n',
      secret: 's',
    })
  })

  it('开启后剔除隐藏字段值，变空的父级对象级联删除', () => {
    const instance = getInstance(
      mountForm(hiddenSchema, { omitHiddenValues: true }),
    )
    expect(instance.getValues()).toEqual({
      detail: { code: '001' },
      name: 'n',
    })
  })

  it('隐藏字段的值在内部状态始终保留，取消剔除后恢复输出', async () => {
    const wrapper = mountForm(hiddenSchema, { omitHiddenValues: true })
    await wrapper.setProps({ omitHiddenValues: false })

    expect(getInstance(wrapper).getValues()).toEqual({
      detail: { city: 'hz', code: '001' },
      extra: { note: 'x' },
      name: 'n',
      secret: 's',
    })
  })
})

describe('SForm 诊断报告', () => {
  beforeEach(() => {
    errorMessages = []
    warningMessages = []
    setSFormDiagnostics({
      error(message) {
        errorMessages.push(message)
      },
      warn(message) {
        warningMessages.push(message)
      },
    })
    setSFormAdapter(testAdapter)
  })

  it('schema 中重复 field 触发错误报告', () => {
    mountForm([
      { field: 'dup', type: 'stubText' },
      { field: 'dup', type: 'stubText' },
    ])
    expect(errorMessages.some((message) => message.includes('重复'))).toBe(true)
  })

  it('未注册的组件类型触发错误报告且字段不渲染', () => {
    const wrapper = mountForm([
      { field: 'ok', type: 'stubText' },
      { field: 'ghost', type: 'nope' } as unknown as SFormSchemaNode,
    ])

    expect(errorMessages.some((message) => message.includes('nope'))).toBe(true)
    expect(wrapper.find('[data-sform-field="ghost"]').exists()).toBe(false)
    expect(wrapper.find('[data-sform-field="ok"]').exists()).toBe(true)
  })

  it('表单卸载后 validate 报告错误并跳过校验', async () => {
    const wrapper = mountForm([{ field: 'name', type: 'stubText' }])
    const instance = getInstance(wrapper)
    wrapper.unmount()

    await expect(instance.validate()).resolves.toEqual({
      fields: {},
      valid: true,
    })
    expect(errorMessages.some((message) => message.includes('尚未挂载'))).toBe(
      true,
    )
  })
})

describe('SForm revealField 链式定位', () => {
  beforeEach(() => {
    setSFormDiagnostics({
      error() {},
      warn() {},
    })
    setSFormAdapter(testAdapter)
    revealCalls.length = 0
  })

  it('无分组字段直接委托根布局定位', () => {
    const wrapper = mountForm([{ field: 'name', type: 'stubText' }])
    getInstance(wrapper).revealField('name')

    expect(revealCalls).toEqual(['name'])
  })

  it('嵌套分组字段由外向内逐层委托', () => {
    const wrapper = mountForm([
      {
        group: {
          children: [
            {
              group: {
                children: [{ field: 'deep', type: 'stubText' }],
                layout: 'test-reveal',
              },
              id: 'inner',
            },
          ],
          layout: 'test-reveal',
        },
        id: 'outer',
      },
    ])
    getInstance(wrapper).revealField('deep')

    expect(revealCalls).toEqual(['outer', 'inner', 'deep'])
  })

  afterEach(() => {
    resetSFormDiagnostics()
    setSFormAdapter(tdesignSFormAdapter)
  })
})

afterEach(() => {
  resetSFormDiagnostics()
  setSFormAdapter(tdesignSFormAdapter)
})
