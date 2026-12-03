// @vitest-environment jsdom
/* 测试桩件：记录型 adapter（截获 itemBindings 输入与 validateField 调用），
   校验行为经模块级 validateFieldImpl 按用例注入 */

import type { PropType } from 'vue'

import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'

import type {
  SFormAdapter,
  SFormItemBindingInput,
  SFormRuleCheckResult,
} from '../adapter'
import type {
  DeclareSFormComponent,
  SFormControlProps,
  SFormInstance,
  SFormSchema,
  SFormValues,
} from '../types'

import { setSFormAdapter, tdesignSFormAdapter } from '../adapter'
import { resetSFormDiagnostics, setSFormDiagnostics } from '../diagnostics'
import { registerSFormComponent, SForm } from '../index'

declare module '../types' {
  interface SFormComponentRegistry extends DeclareSFormComponent<
    'statesText',
    SFormControlProps & { disabled?: boolean; readonly?: boolean }
  > {}

  interface SFormComponentRegistry extends DeclareSFormComponent<
    'renderCounter',
    { modelValue?: unknown }
  > {}
}

/* ---------------- 记录桩件 ---------------- */

const StatesText = defineComponent({
  emits: ['update:modelValue'],
  name: 'StatesText',
  props: {
    disabled: { default: false, type: Boolean },
    modelValue: {
      default: undefined,
      type: null as unknown as PropType<unknown>,
    },
    readonly: { default: false, type: Boolean },
  },
  setup(props, { emit }) {
    receivedBindings.push({
      disabled: props.disabled,
      readonly: props.readonly,
    })
    return () => {
      receivedBindings.push({
        disabled: props.disabled,
        readonly: props.readonly,
      })
      return h('input', {
        class: 'states-text',
        onInput: (event: Event) => {
          const target = event.target as HTMLInputElement
          emit('update:modelValue', target.value)
        },
        value: props.modelValue == null ? '' : String(props.modelValue),
      })
    }
  },
})

let renderCount = 0
const receivedModelRefs: unknown[] = []

const RenderCounter = defineComponent({
  emits: ['update:modelValue'],
  name: 'RenderCounter',
  props: {
    modelValue: {
      default: undefined,
      type: null as unknown as PropType<unknown>,
    },
  },
  setup(props) {
    return () => {
      renderCount += 1
      receivedModelRefs.push(props.modelValue)
      return h('div', { class: 'render-counter' }, String(renderCount))
    }
  },
})

registerSFormComponent('statesText', StatesText)
registerSFormComponent('renderCounter', RenderCounter)

/* ---------------- 记录型 adapter ---------------- */

const adapterItemInputs: SFormItemBindingInput[] = []
const receivedBindings: Array<{ disabled: boolean; readonly: boolean }> = []
const validateFieldLog: Array<{
  field: string
  rules: unknown[]
  value: unknown
}> = []

let validateFieldImpl: (
  value: unknown,
  rules: unknown[],
  context: { field: string; label?: string; values: SFormValues },
) => Promise<SFormRuleCheckResult[]> = async () => []

const statesAdapter: SFormAdapter = {
  clearValidate() {},
  form: defineComponent({
    name: 'StatesStubForm',
    setup(_, { expose, slots }) {
      expose({ clearValidate: () => {} })
      return () => h('form', { class: 'states-stub-form' }, slots.default?.())
    },
  }),
  formBindings(values, props) {
    return { ...props, data: values }
  },
  formItem: defineComponent({
    name: 'StatesStubFormItem',
    props: {
      name: { default: undefined, type: String },
    },
    setup(props, { slots }) {
      return () =>
        h('div', { 'data-sform-field': props.name }, slots.default?.())
    },
  }),
  itemBindings(input, props) {
    adapterItemInputs.push(input)
    return { ...props, name: input.field }
  },
  validateField(value, rules, context) {
    validateFieldLog.push({ field: context.field, rules, value })
    return validateFieldImpl(value, rules, context)
  },
}

function lastInputFor(field: string): SFormItemBindingInput | undefined {
  const inputs = adapterItemInputs.filter((input) => input.field === field)
  return inputs.at(-1)
}

function lastBinding(): { disabled: boolean; readonly: boolean } {
  return receivedBindings.at(-1) ?? { disabled: false, readonly: false }
}

const requiredFail = (message: string) => async (value: unknown) => {
  const passed = typeof value === 'string' && value.length > 0
  if (passed) {
    return []
  }
  return [{ message, result: false }]
}

function flushPromises(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0)
  })
}

function mountStatesForm(
  schema: SFormSchema,
  extraProps: Record<string, unknown> = {},
) {
  return mount(SForm, {
    props: {
      modelValue: {},
      schema,
      ...extraProps,
    },
  })
}

function getInstance(
  wrapper: ReturnType<typeof mountStatesForm>,
): SFormInstance {
  return wrapper.vm as unknown as SFormInstance
}

beforeEach(() => {
  setSFormDiagnostics({
    error() {},
    warn() {},
  })
  setSFormAdapter(statesAdapter)
  adapterItemInputs.length = 0
  receivedBindings.length = 0
  receivedModelRefs.length = 0
  validateFieldLog.length = 0
  renderCount = 0
  validateFieldImpl = async () => []
})

afterEach(() => {
  resetSFormDiagnostics()
  setSFormAdapter(tdesignSFormAdapter)
})

/* ---------------- 字段状态 ---------------- */

describe('字段状态（touched / 实时校验）', () => {
  it('仅用户输入路径标记 touched，程序化写值不标记', async () => {
    const wrapper = mountStatesForm([
      { field: 'name', type: 'statesText' },
      { field: 'age', type: 'statesText' },
    ])
    const instance = getInstance(wrapper)

    await wrapper.find('input.states-text').setValue('typed')
    await flushPromises()

    expect(instance.isFieldTouched('name')).toBe(true)
    expect(instance.isFieldTouched('age')).toBe(false)

    instance.setValues({ age: 'x' })
    instance.setFieldValue('age', 'y')

    expect(instance.isFieldTouched('age')).toBe(false)
    expect(instance.isFieldsTouched()).toBe(true)
    // antd 语义：缺省 any-touched，allTouched=true 时要求全部已操作
    expect(instance.isFieldsTouched(['name', 'age'])).toBe(true)
    expect(instance.isFieldsTouched(['name'], true)).toBe(true)
    expect(instance.isFieldsTouched(['age'], true)).toBe(false)
    expect(instance.isFieldsTouched(['age'])).toBe(false)
  })

  it('用户输入触发 change 校验并写回错误，输入合法后清除', async () => {
    validateFieldImpl = requiredFail('必填')
    const wrapper = mountStatesForm([
      {
        field: 'name',
        rules: [{ message: '必填', required: true }],
        type: 'statesText',
      },
    ])
    const instance = getInstance(wrapper)

    // 挂载不触发校验
    expect(validateFieldLog).toHaveLength(0)

    await wrapper.find('input.states-text').setValue('a')
    await flushPromises()
    expect(instance.getFieldError('name')).toEqual([])

    await wrapper.find('input.states-text').setValue('')
    await flushPromises()
    expect(instance.getFieldError('name')).toEqual(['必填'])
    expect(lastInputFor('name')?.status).toBe('error')

    await wrapper.find('input.states-text').setValue('abc')
    await flushPromises()
    expect(instance.getFieldError('name')).toEqual([])
    expect(lastInputFor('name')?.status).toBeUndefined()
  })

  it('blur 触发 blur 规则，change 不触发 blur 专属规则', async () => {
    validateFieldImpl = async () => [{ message: 'blur-only', result: false }]
    const wrapper = mountStatesForm([
      {
        field: 'name',
        rules: [{ message: 'x', trigger: 'blur', validator: () => true }],
        type: 'statesText',
      },
    ])
    const instance = getInstance(wrapper)

    await wrapper.find('input.states-text').setValue('typed')
    await flushPromises()
    expect(validateFieldLog).toHaveLength(0)
    expect(instance.getFieldError('name')).toEqual([])

    await wrapper.find('input.states-text').trigger('blur')
    await flushPromises()
    expect(validateFieldLog).toHaveLength(1)
    expect(instance.getFieldError('name')).toEqual(['blur-only'])
  })

  it('warning 消息与 error 分流且不阻塞提交', async () => {
    validateFieldImpl = async () => [
      { message: '仅提示', result: false, type: 'warning' },
    ]
    const wrapper = mountStatesForm([
      {
        field: 'name',
        rules: [{ message: 'x', validator: () => true }],
        type: 'statesText',
      },
    ])
    const instance = getInstance(wrapper)

    await wrapper.find('input.states-text').setValue('typed')
    await flushPromises()

    expect(instance.getFieldWarnings('name')).toEqual(['仅提示'])
    expect(instance.getFieldError('name')).toEqual([])
    expect(lastInputFor('name')?.status).toBe('warning')

    const result = await instance.validate()
    expect(result.valid).toBe(true)
    await expect(instance.submit()).resolves.toEqual({ name: 'typed' })
  })

  it('异步校验期间 validating 置位，完成后复位', async () => {
    let release: () => void = () => {}
    validateFieldImpl = () => {
      return new Promise((resolve) => {
        release = () => {
          resolve([{ message: 'async-error', result: false }])
        }
      })
    }
    const wrapper = mountStatesForm([
      {
        field: 'name',
        rules: [{ message: 'x', required: true }],
        type: 'statesText',
      },
    ])
    const instance = getInstance(wrapper)

    await wrapper.find('input.states-text').setValue('a')
    await flushPromises()

    expect(instance.getFieldState('name').validating).toBe(true)
    expect(lastInputFor('name')?.status).toBe('validating')

    release()
    await flushPromises()

    expect(instance.getFieldState('name').validating).toBe(false)
    expect(instance.getFieldError('name')).toEqual(['async-error'])
  })

  it('手动 status 覆盖自动推导', async () => {
    validateFieldImpl = requiredFail('必填')
    const wrapper = mountStatesForm([
      {
        field: 'name',
        rules: [{ message: '必填', required: true }],
        status: 'success',
        type: 'statesText',
      },
    ])
    const instance = getInstance(wrapper)

    await wrapper.find('input.states-text').setValue('')
    await flushPromises()
    expect(instance.getFieldError('name')).toEqual(['必填'])
    expect(lastInputFor('name')?.status).toBe('success')
  })

  it('help 一等文案传给 adapter', () => {
    mountStatesForm([{ field: 'name', help: '提示文案', type: 'statesText' }])

    expect(lastInputFor('name')?.help).toBe('提示文案')
  })

  it('setFieldState 手动写入、清除与 touched 置位', () => {
    const wrapper = mountStatesForm([{ field: 'name', type: 'statesText' }])
    const instance = getInstance(wrapper)

    instance.setFieldState('name', { errorMessages: ['手动错误'] })
    expect(instance.getFieldError('name')).toEqual(['手动错误'])
    expect(instance.getFieldsError()).toEqual({ name: ['手动错误'] })

    instance.setFieldState('name', { touched: true })
    expect(instance.isFieldTouched('name')).toBe(true)

    instance.setFieldState('name', { errorMessages: [] })
    expect(instance.getFieldError('name')).toEqual([])
    expect(instance.getFieldsError()).toEqual({})
  })
})

/* ---------------- validateFields 选项 ---------------- */

describe('validateFields 选项', () => {
  it('forwards scheduled validator failures to the Vue boundary', async () => {
    const failure = new Error('Scheduled validator failed')
    const errorHandler = vi.fn()
    validateFieldImpl = async () => {
      throw failure
    }
    const wrapper = mount(SForm, {
      global: { config: { errorHandler } },
      props: {
        modelValue: {},
        schema: [
          { field: 'name', rules: [{ required: true }], type: 'statesText' },
        ],
      },
    })
    await wrapper.find('input.states-text').setValue('typed')
    await flushPromises()
    expect(errorHandler.mock.calls[0]?.[0]).toBe(failure)
    expect(getInstance(wrapper).getFieldState('name').validating).toBe(false)
    wrapper.unmount()
  })
  it('rejects validation and submission when a validator throws', async () => {
    const failure = new Error('Validator failed')
    validateFieldImpl = async () => {
      throw failure
    }
    const wrapper = mountStatesForm([
      { field: 'name', rules: [{ required: true }], type: 'statesText' },
    ])
    const instance = getInstance(wrapper)
    await expect(instance.validate()).rejects.toBe(failure)
    await expect(instance.submit()).rejects.toBe(failure)
    expect(instance.getFieldState('name').validating).toBe(false)
    expect(wrapper.emitted('submit')).toBeUndefined()
    wrapper.unmount()
  })
  const doubleRequiredSchema: SFormSchema = [
    {
      field: 'first',
      rules: [{ message: 'first-required', required: true }],
      type: 'statesText',
    },
    {
      field: 'second',
      rules: [{ message: 'second-required', required: true }],
      type: 'statesText',
    },
  ]

  it('validate 汇总结构化结果', async () => {
    validateFieldImpl = async (value, _rules, context) => {
      const passed = typeof value === 'string' && value.length > 0
      if (passed) {
        return []
      }
      return [{ message: `${context.field}-required`, result: false }]
    }
    const wrapper = mountStatesForm(doubleRequiredSchema)
    const instance = getInstance(wrapper)

    const result = await instance.validate()
    expect(result.valid).toBe(false)
    expect(result.fields.first.errorMessages).toEqual(['first-required'])
    expect(result.fields.second.errorMessages).toEqual(['second-required'])
    expect(instance.getFieldsError()).toEqual({
      first: ['first-required'],
      second: ['second-required'],
    })
  })

  it('validateOnly 只算不落盘', async () => {
    validateFieldImpl = async () => [
      { message: 'only-computed', result: false },
    ]
    const wrapper = mountStatesForm([
      {
        field: 'name',
        rules: [{ message: 'x', required: true }],
        type: 'statesText',
      },
    ])
    const instance = getInstance(wrapper)

    const result = await instance.validate({ validateOnly: true })
    expect(result.valid).toBe(false)
    expect(result.fields.name.errorMessages).toEqual(['only-computed'])
    expect(instance.getFieldError('name')).toEqual([])
  })

  it('dirty 只校验已 touched 字段', async () => {
    validateFieldImpl = async () => []
    const wrapper = mountStatesForm(doubleRequiredSchema)
    const instance = getInstance(wrapper)

    await wrapper.find('input.states-text').setValue('typed')
    await flushPromises()
    validateFieldLog.length = 0

    await instance.validate({ dirty: true })
    expect(validateFieldLog.map((entry) => entry.field)).toEqual(['first'])

    validateFieldLog.length = 0
    await instance.validate()
    expect(validateFieldLog.map((entry) => entry.field)).toEqual([
      'first',
      'second',
    ])
  })

  it('hidden 字段跳过校验', async () => {
    validateFieldImpl = async () => []
    const wrapper = mountStatesForm([
      {
        field: 'visible',
        rules: [{ message: 'x', required: true }],
        type: 'statesText',
      },
      {
        field: 'secret',
        hidden: true,
        rules: [{ message: 'x', required: true }],
        type: 'statesText',
      },
    ])
    const instance = getInstance(wrapper)

    const result = await instance.validate()
    expect(validateFieldLog.map((entry) => entry.field)).toEqual(['visible'])
    expect(result.fields.secret).toBeUndefined()
  })
})

/* ---------------- dependencies 联动 ---------------- */

describe('dependencies 联动', () => {
  it('上游输入触发依赖字段重校验，程序化写值不触发', async () => {
    validateFieldImpl = async (_value, _rules, context) => {
      if (context.field === 'b' && context.values.a === 'bad') {
        return [{ message: 'b-check', result: false }]
      }
      return []
    }
    const wrapper = mountStatesForm([
      { field: 'a', type: 'statesText' },
      {
        dependencies: ['a'],
        field: 'b',
        rules: [{ message: 'x', required: true }],
        type: 'statesText',
      },
    ])
    const instance = getInstance(wrapper)

    await wrapper.find('input.states-text').setValue('bad')
    await flushPromises()

    expect(instance.getFieldError('b')).toEqual(['b-check'])

    await wrapper.find('input.states-text').setValue('good')
    await flushPromises()
    expect(instance.getFieldError('b')).toEqual([])

    validateFieldLog.length = 0
    instance.setValues({ a: 'bad' })
    await flushPromises()
    expect(validateFieldLog).toHaveLength(0)
    expect(instance.getFieldError('b')).toEqual([])
  })
})

/* ---------------- 表单级 disabled / readonly ---------------- */

describe('表单级 disabled / readonly', () => {
  it('一等 disabled 与字段级 disabled 合并（表单级强制）', () => {
    mountStatesForm([{ field: 'name', type: 'statesText' }], {
      disabled: true,
    })
    expect(lastBinding().disabled).toBe(true)

    receivedBindings.length = 0
    mountStatesForm([
      {
        field: 'name',
        props: { disabled: true },
        type: 'statesText',
      },
    ])
    expect(lastBinding().disabled).toBe(true)

    receivedBindings.length = 0
    mountStatesForm(
      [
        {
          field: 'name',
          props: { disabled: false },
          type: 'statesText',
        },
      ],
      { disabled: true },
    )
    expect(lastBinding().disabled).toBe(true)
    expect(lastBinding().readonly).toBe(false)
  })

  it('一等 readonly 与 formProps 回落', () => {
    mountStatesForm([{ field: 'name', type: 'statesText' }], {
      readonly: true,
    })
    expect(lastBinding().readonly).toBe(true)
    expect(lastBinding().disabled).toBe(false)

    receivedBindings.length = 0
    mountStatesForm([{ field: 'name', type: 'statesText' }], {
      formProps: { disabled: true, readonly: true },
    })
    expect(lastBinding().disabled).toBe(true)
    expect(lastBinding().readonly).toBe(true)
  })
})

/* ---------------- lastEmitted 回流 ---------------- */

describe('lastEmitted 回流', () => {
  it('父组件原样回传 emit 快照时，内部值不被快照重新赋值（引用恒定）', async () => {
    let modelValue: SFormValues = {}
    let applySetProps: ((value: SFormValues) => Promise<void>) | undefined =
      undefined

    const wrapper = mount(SForm, {
      props: {
        modelValue,
        'onUpdate:modelValue': (value: SFormValues) => {
          modelValue = value
          void applySetProps?.(value)
        },
        schema: [
          {
            defaultValue: { level: 1 },
            field: 'meta',
            type: 'renderCounter',
          },
        ],
      },
    })
    applySetProps = (value) => {
      return wrapper.setProps({ modelValue: value })
    }

    // 挂载期 applyDefaults 已 emit 快照；v-model 原样回传（guard 命中）→
    // 回环被断开：无值重灌、无冗余重渲染
    const refsAfterMount = receivedModelRefs.length
    await applySetProps(modelValue)
    await flushPromises()
    expect(receivedModelRefs.length).toBe(refsAfterMount)

    // 程序化写值 → 正常渲染一次；新快照回传仍命中 guard，不再触发渲染
    getInstance(wrapper).setValues({ meta: { level: 2 } })
    await flushPromises()
    const refsAfterSetValues = receivedModelRefs.length
    expect(refsAfterSetValues).toBe(refsAfterMount + 1)
    expect(receivedModelRefs.at(-1)).not.toBe(receivedModelRefs[0])

    await applySetProps(modelValue)
    await flushPromises()
    expect(receivedModelRefs.length).toBe(refsAfterSetValues)
  })
})

/* ---------------- TDesign adapter 映射 ---------------- */

describe('TDesign adapter 映射', () => {
  it('validateField 为无 message 的失败补默认文案', async () => {
    const failures = await tdesignSFormAdapter.validateField(
      '',
      [{ required: true }],
      { field: 'name', label: '名称', values: {} },
    )
    expect(failures).toHaveLength(1)
    expect(failures[0].message).toBe('名称必填')
    expect(failures[0].type).toBe('error')

    const withMessage = await tdesignSFormAdapter.validateField(
      '',
      [{ message: '自定义', required: true }],
      { field: 'name', label: '名称', values: {} },
    )
    expect(withMessage[0].message).toBe('自定义')
  })

  it('validateField 通过时返回空数组', async () => {
    const failures = await tdesignSFormAdapter.validateField(
      'value',
      [{ required: true }],
      { field: 'name', label: '名称', values: {} },
    )
    expect(failures).toEqual([])
  })

  it('itemBindings 将校验消息映射到状态提示并保留手动帮助', () => {
    const baseInput: SFormItemBindingInput = {
      field: 'name',
      label: '名称',
      messages: { errorMessages: [], warningMessages: [] },
    }

    const withStatus = tdesignSFormAdapter.itemBindings(
      { ...baseInput, status: 'validating' },
      {},
    )
    expect(withStatus.status).toBe('validating')

    const withSingleError = tdesignSFormAdapter.itemBindings(
      {
        ...baseInput,
        messages: { errorMessages: ['第一条'], warningMessages: [] },
      },
      {},
    )
    expect(withSingleError.tips).toBe('第一条')
    expect(withSingleError.help).toBeUndefined()

    const withMultipleErrors = tdesignSFormAdapter.itemBindings(
      {
        ...baseInput,
        messages: { errorMessages: ['第一条', '第二条'], warningMessages: [] },
      },
      {},
    )
    expect(typeof withMultipleErrors.tips).toBe('function')

    const hiddenMessages = tdesignSFormAdapter.itemBindings(
      {
        ...baseInput,
        messages: { errorMessages: ['第一条'], warningMessages: [] },
        showMessage: false,
      },
      {},
    )
    expect(hiddenMessages.tips).toBeUndefined()

    const manualHelp = tdesignSFormAdapter.itemBindings(
      {
        ...baseInput,
        help: '手动提示',
        messages: { errorMessages: ['第一条'], warningMessages: [] },
      },
      {},
    )
    expect(manualHelp.help).toBe('手动提示')
    expect(manualHelp.tips).toBeUndefined()

    const manualTips = tdesignSFormAdapter.itemBindings(
      {
        ...baseInput,
        messages: { errorMessages: ['第一条'], warningMessages: [] },
      },
      { tips: '自定义提示' },
    )
    expect(manualTips.tips).toBe('自定义提示')
  })

  it('itemBindings 必填星号补偿与一等 required', () => {
    const baseInput: SFormItemBindingInput = {
      field: 'name',
      label: '名称',
      messages: { errorMessages: [], warningMessages: [] },
    }

    const withRequiredRule = tdesignSFormAdapter.itemBindings(
      { ...baseInput, rules: [{ message: 'x', required: true }] },
      {},
    )
    expect(withRequiredRule.requiredMark).toBe(true)
    // 规则不再透传 FormItem，避免双重校验
    expect(withRequiredRule.rules).toBeUndefined()

    const pinnedByForm = tdesignSFormAdapter.itemBindings(
      {
        ...baseInput,
        requiredMarkPinned: false,
        rules: [{ message: 'x', required: true }],
      },
      {},
    )
    expect(pinnedByForm.requiredMark).toBeUndefined()

    const pinnedByItem = tdesignSFormAdapter.itemBindings(
      { ...baseInput, rules: [{ message: 'x', required: true }] },
      { requiredMark: false },
    )
    // itemProps 的 requiredMark 经展开自然携带，且不被补偿覆盖
    expect(pinnedByItem.requiredMark).toBe(false)

    const explicitRequired = tdesignSFormAdapter.itemBindings(
      { ...baseInput, required: false },
      {},
    )
    expect(explicitRequired.requiredMark).toBe(false)
  })
})
