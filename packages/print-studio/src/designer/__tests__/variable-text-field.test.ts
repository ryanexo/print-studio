import type { VueWrapper } from '@vue/test-utils'

import { mount } from '@vue/test-utils'
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { nextTick } from 'vue'

import type { BindingVariable } from '../../core/binding-expression'
import type { SchemaFieldType } from '../../core/types'

import { ZIndexKey } from '../../composables/use-z-index'
import { bindingFormatterRegistry } from '../../core/binding-formatters'
// @vitest-environment jsdom
import { registerBuiltinElements } from '../../elements'
import { i18n } from '../../locales/runtime'
import VariableFormatterEditor from '../components/variable-text/variable-formatter-editor.vue'
import VariableTextField from '../components/variable-text/variable-text-field.vue'
import { getEditorContext } from '../context/editor-context'
import { getTextInput } from '../services/text-input'

registerBuiltinElements()

const ctx = getEditorContext()
const wrappers: VueWrapper[] = []
let pinia: ReturnType<typeof createPinia>

beforeEach(() => {
  pinia = createPinia()
  setActivePinia(pinia)
})

afterEach(() => {
  for (const wrapper of wrappers.splice(0)) {
    wrapper.unmount()
  }
  disposePinia(pinia)
})

function mountField(modelValue: string, props: Record<string, unknown> = {}) {
  const wrapper = mount(VariableTextField, {
    attachTo: document.body,
    global: { provide: { [ZIndexKey]: ctx.zIndex } },
    props: { modelValue, ...props },
  })
  wrappers.push(wrapper)
  return wrapper
}

function mountFormatterEditor(
  variable: BindingVariable,
  type?: SchemaFieldType,
) {
  const wrapper = mount(VariableFormatterEditor, {
    attachTo: document.body,
    global: { provide: { [ZIndexKey]: ctx.zIndex } },
    props: {
      field: type
        ? {
            label: 'Field',
            source: { key: 'order', kind: 'dataSource', label: 'Order' },
            type,
          }
        : undefined,
      variable,
    },
  })
  wrappers.push(wrapper)
  return wrapper
}

describe('variable text field', () => {
  it('keeps component identities fixed while state changes', async () => {
    const wrapper = mountField('{{ missing.value }}')
    const chip = wrapper.get('[data-component="variable-text__chip"]')

    expect(wrapper.attributes('data-component')).toBe('variable-text')
    expect(chip.attributes('data-invalid')).toBe('true')
    await wrapper.setProps({ disabled: true, multiline: true })

    expect(wrapper.attributes('data-component')).toBe('variable-text')
    expect(wrapper.attributes('data-disabled')).toBe('true')
    expect(wrapper.attributes('data-multiline')).toBe('true')
    expect(chip.attributes('data-component')).toBe('variable-text__chip')
    expect(chip.attributes('data-invalid')).toBe('true')
  })

  it('replaces the complete value including chips, multiline text and empty input', async () => {
    const wrapper = mountField('Old {{ $document.pageNumber }}', {
      multiline: true,
    })
    const element = wrapper.get('[data-component="variable-text__editor"]')
      .element as HTMLElement
    const control = getTextInput(element)
    const value = 'New\n{{ $document.pageCount }}'

    expect(control?.multiline()).toBe(true)
    control?.write(value)
    await nextTick()
    expect(control?.read()).toBe(value)
    expect(wrapper.get('[data-component="variable-text__chip"]').text()).toBe(
      '总页数',
    )
    control?.write('')
    await nextTick()
    expect(control?.read()).toBe('')
    expect(
      wrapper.findAll('[data-component="variable-text__chip"]'),
    ).toHaveLength(0)
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([''])
  })

  it.each(['readonly', 'disabled'])(
    'does not write to a %s text control',
    (mode) => {
      const source = 'Original {{ $document.pageNumber }}'
      const wrapper = mountField(source, { [mode]: true })
      const element = wrapper.get('[data-component="variable-text__editor"]')
        .element as HTMLElement
      const control = getTextInput(element)
      expect(control?.editable()).toBe(false)
      control?.write('Changed')
      expect(control?.read()).toBe(source)
      expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    },
  )

  it.each(['readonly', 'disabled'])(
    'does not mutate %s content through clipboard events',
    async (mode) => {
      const source = 'A {{ $document.pageNumber }}'
      const wrapper = mountField(source, { [mode]: true })
      const editor = wrapper.get('[data-component="variable-text__editor"]')
      const range = document.createRange()
      range.selectNodeContents(editor.element)
      document.getSelection()?.removeAllRanges()
      document.getSelection()?.addRange(range)
      const clipboardData = {
        getData: () => '{{ $document.pageCount }}',
        setData: () => {},
      }

      await editor.trigger('cut', { clipboardData })
      await editor.trigger('paste', { clipboardData })

      expect(wrapper.emitted('update:modelValue')).toBeUndefined()
      expect(wrapper.get('[data-component="variable-text__chip"]').text()).toBe(
        '当前页码',
      )
    },
  )

  it('leaves when clicking a non-focusable surface outside the focused editor', async () => {
    const wrapper = mountField('Draft')
    const editor = wrapper.get('[data-component="variable-text__editor"]')
    ;(editor.element as HTMLElement).focus()
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    document.body.dispatchEvent(
      new MouseEvent('click', { bubbles: true, detail: 1 }),
    )
    await nextTick()

    expect(wrapper.emitted('leave')).toHaveLength(1)
  })

  it('renders variables as non-editable atomic chips and keeps the string model', () => {
    const wrapper = mountField('A {{ $document.pageNumber }} B')
    const chip = wrapper.get('[data-component="variable-text__chip"]')

    expect(chip.attributes('contenteditable')).toBe('false')
    expect(chip.attributes('data-expression')).toBe(
      '{{ $document.pageNumber }}',
    )
    expect(chip.text()).toBe('当前页码')
  })

  it('refreshes variable labels when the locale changes', async () => {
    const wrapper = mountField('{{ $document.pageNumber }}')
    const previousLocale = i18n.global.locale.value
    const previousMessages = i18n.global.getLocaleMessage('en')
    i18n.global.setLocaleMessage('en', {
      designer: { documentVariables: { pageNumber: 'Page number' } },
    })

    try {
      i18n.global.locale.value = 'en'
      await nextTick()

      expect(wrapper.get('[data-component="variable-text__chip"]').text()).toBe(
        'Page number',
      )
      expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    } finally {
      i18n.global.locale.value = previousLocale
      i18n.global.setLocaleMessage('en', previousMessages)
      await nextTick()
    }
  })

  it('removes a whole chip with one Backspace and never edits its characters', async () => {
    const wrapper = mountField('A{{ $document.pageNumber }}B')
    const editor = wrapper.get('[data-component="variable-text__editor"]')
    const trailing = editor.element.lastChild as Text
    const range = document.createRange()
    range.setStart(trailing, 0)
    range.collapse(true)
    document.getSelection()?.removeAllRanges()
    document.getSelection()?.addRange(range)

    await nextTick()
    await editor.trigger('keydown', { code: 'Backspace', key: 'Backspace' })
    await nextTick()

    expect(
      wrapper.find('[data-component="variable-text__chip"]').exists(),
    ).toBe(false)
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual(['AB'])
  })

  it('retains a measurable caret node after consecutive variables appended to text', async () => {
    const wrapper = mountField('Prefix')
    const editor = wrapper.get<HTMLElement>(
      '[data-component="variable-text__editor"]',
    )
    const text = editor.element.firstChild
    if (!(text instanceof Text)) {
      throw new Error('Missing text node')
    }
    const range = document.createRange()
    range.setStart(text, text.length)
    range.collapse(true)
    const selection = document.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)

    for (const path of ['$document.pageNumber', '$document.pageCount']) {
      await editor.trigger('paste', {
        clipboardData: { getData: () => `{{ ${path} }}` },
      })
      const chip = editor.element.querySelector(
        `[data-expression="{{ ${path} }}"]`,
      )
      expect(chip?.nextSibling).toBeInstanceOf(Text)
      expect(chip?.nextSibling?.textContent?.length).toBeGreaterThan(0)
    }
    expect(getTextInput(editor.element)?.read()).toBe(
      'Prefix{{ $document.pageNumber }}{{ $document.pageCount }}',
    )
  })

  it('restores pasted expressions as chips and strips newlines in single-line mode', async () => {
    const wrapper = mountField('')
    const editor = wrapper.get('[data-component="variable-text__editor"]')
    const clipboardData = {
      getData: () => 'x\n{{ $document.pageCount }}',
    }

    await editor.trigger('paste', { clipboardData })

    expect(
      wrapper.findAll('[data-component="variable-text__chip"]'),
    ).toHaveLength(1)
    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([
      'x {{ $document.pageCount }}',
    ])
  })

  it('updates the chip expression when its formatter changes', async () => {
    const wrapper = mountField('{{ $document.now }}')
    await wrapper.get('[data-component="variable-text__chip"]').trigger('click')
    const formatter = wrapper.getComponent(VariableFormatterEditor)
    expect(
      formatter.get('[data-component="variable-formatter__source"]').text(),
    ).toContain('文档变量')

    formatter.vm.$emit('update:variable', {
      args: ['HH:mm'],
      formatter: 'date',
      path: '$document.now',
    })
    await nextTick()

    expect(wrapper.emitted('update:modelValue')?.at(-1)).toEqual([
      '{{ $document.now | date:HH:mm }}',
    ])
    expect(wrapper.get('[data-component="variable-text__chip"]').text()).toBe(
      '输出时间 · 日期时间',
    )
  })

  it('labels a grouped number chip without rewriting the binding', async () => {
    const expression = '{{ $document.pageNumber | thousand:2 }}'
    const wrapper = mountField(expression)
    const chip = wrapper.get('[data-component="variable-text__chip"]')
    expect(chip.text()).toBe('当前页码 · 小数位与分组')
    expect(chip.attributes('title')).toBe(expression)
    await chip.trigger('click')
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })

  it('shows when the variable source could not be resolved', async () => {
    const wrapper = mountField('{{ missing.field }}')
    await wrapper.get('[data-component="variable-text__chip"]').trigger('click')
    const formatter = wrapper.getComponent(VariableFormatterEditor)
    expect(
      formatter
        .get('[data-component="variable-formatter__source"] [title]')
        .text(),
    ).toBe('未解析')
    expect(formatter.get('strong').text()).toBe('字段')
    expect(formatter.get('code').text()).toBe('missing.field')
    expect(formatter.text()).toContain('字段路径')
  })

  it('closes the formatter when the model replaces its chip', async () => {
    const wrapper = mountField('{{ $document.now }}')
    await wrapper.get('[data-component="variable-text__chip"]').trigger('click')
    expect(wrapper.findComponent(VariableFormatterEditor).exists()).toBe(true)

    await wrapper.setProps({ modelValue: '{{ $document.pageCount }}' })

    expect(wrapper.findComponent(VariableFormatterEditor).exists()).toBe(false)
    expect(wrapper.emitted('commit')).toBeUndefined()
    expect(wrapper.get('[data-component="variable-text__chip"]').text()).toBe(
      '总页数',
    )
  })
})

describe('variable formatter editor', () => {
  function optionValues(wrapper: VueWrapper): string[] {
    const options = wrapper.getComponent({ name: 'TSelect' }).props('options')
    return (options as { value: string }[]).map((option) => option.value)
  }

  it.each<[SchemaFieldType, string[]]>([
    [
      'number',
      [
        '',
        'number',
        'currency',
        'percentage',
        'fraction',
        'scientific',
        'chineseNumber',
        'excel',
      ],
    ],
    ['string', ['', 'upper']],
    ['date', ['', 'date']],
    ['boolean', ['']],
  ])('only lists formatters compatible with %s fields', (type, expected) => {
    const wrapper = mountFormatterEditor(
      { args: [], path: 'order.value' },
      type,
    )

    expect(optionValues(wrapper)).toEqual(expected)
  })

  it.each([
    { args: [], display: '1,234.56789', mode: 'unlimited', updated: ['all'] },
    {
      args: ['4', '2'],
      display: '1,234.5679',
      mode: 'range',
      updated: ['4', '2'],
    },
    {
      args: ['2', '', 'false'],
      display: '1234.57',
      mode: 'fixed',
      updated: ['2', '', 'true'],
    },
  ])(
    'edits thousand:$args through the shared number format',
    async ({ args, display, mode, updated }) => {
      const path = 'order.total'
      const wrapper = mountFormatterEditor(
        { args, formatter: 'thousand', path },
        'number',
      )
      expect(
        wrapper.getComponent({ name: 'TSelect' }).props('modelValue'),
      ).toBe('number')
      const fields = wrapper.get('[data-component="decimal-display-fields"]')
      expect(fields.getComponent({ name: 'TSelect' }).props('modelValue')).toBe(
        mode,
      )
      expect(
        wrapper.get('[data-component="variable-formatter__examples"]').text(),
      ).toContain(display)
      expect(wrapper.emitted('update:variable')).toBeUndefined()

      const grouping = fields.getComponent({ name: 'TSwitch' })
      const useGrouping = args[2] !== 'false'
      expect(grouping.props('modelValue')).toBe(useGrouping)
      grouping.vm.$emit('update:modelValue', !useGrouping)
      await nextTick()
      expect(wrapper.emitted('update:variable')?.at(-1)).toEqual([
        { args: updated, formatter: 'number', path },
      ])
    },
  )

  it('keeps plugin replacements independent from built-in groups', async () => {
    const unregister = bindingFormatterRegistry.register({
      label: () => 'Custom lowercase',
      name: 'lower',
      params: [],
      types: ['string'],
    })
    try {
      const path = 'order.code'
      const wrapper = mountFormatterEditor(
        { args: [], formatter: 'upper', path },
        'string',
      )
      expect(optionValues(wrapper)).toEqual(['', 'upper', 'lower'])
      expect(wrapper.findAllComponents({ name: 'TSelect' })).toHaveLength(1)
      await wrapper.setProps({
        variable: { args: [], formatter: 'lower', path },
      })
      const selects = wrapper.findAllComponents({ name: 'TSelect' })
      expect(selects).toHaveLength(1)
      expect(selects[0].props('modelValue')).toBe('lower')
    } finally {
      unregister()
    }
  })

  it('keeps the symbol and display options when selecting the accounting variant', async () => {
    const path = 'order.total'
    const args = ['$', '4', '2', 'false']
    const wrapper = mountFormatterEditor(
      { args, formatter: 'currency', path },
      'number',
    )
    const [category, variant] = wrapper.findAllComponents({ name: 'TSelect' })
    expect(category.props('modelValue')).toBe('currency')
    expect(variant.props('options')).toEqual([
      { label: '普通金额', value: 'currency' },
      { label: '会计专用', value: 'accounting' },
      { label: '人民币大写', value: 'rmbUppercase' },
    ])
    variant.vm.$emit('change', 'accounting')
    await nextTick()
    expect(wrapper.emitted('update:variable')?.at(-1)).toEqual([
      { args, formatter: 'accounting', path },
    ])

    await wrapper.setProps({
      variable: { args, formatter: 'accounting', path },
    })
    expect(category.props('modelValue')).toBe('currency')
    expect(variant.props('modelValue')).toBe('accounting')
    variant.vm.$emit('change', 'rmbUppercase')
    await nextTick()
    expect(wrapper.emitted('update:variable')?.at(-1)).toEqual([
      { args: [], formatter: 'rmbUppercase', path },
    ])
  })

  it('edits upper and lower as variants of the same letter case format', async () => {
    const path = 'order.code'
    const wrapper = mountFormatterEditor(
      { args: [], formatter: 'lower', path },
      'string',
    )
    const [category, variant] = wrapper.findAllComponents({ name: 'TSelect' })
    expect(category.props('modelValue')).toBe('upper')
    expect(variant.props('modelValue')).toBe('lower')
    expect(wrapper.emitted('update:variable')).toBeUndefined()
    category.vm.$emit('change', 'upper')
    await nextTick()
    expect(wrapper.emitted('update:variable')).toBeUndefined()
    variant.vm.$emit('change', 'upper')
    await nextTick()
    expect(wrapper.emitted('update:variable')?.at(-1)).toEqual([
      { args: [], formatter: 'upper', path },
    ])
  })

  it('selects a formatter with default parameters and exposes its parameters', async () => {
    const wrapper = mountFormatterEditor(
      { args: [], path: 'order.total' },
      'number',
    )

    wrapper.getComponent({ name: 'TSelect' }).vm.$emit('change', 'currency')
    await nextTick()

    expect(wrapper.emitted('update:variable')?.[0]).toEqual([
      { args: ['¥', '2'], formatter: 'currency', path: 'order.total' },
    ])

    await wrapper.setProps({
      variable: {
        args: ['¥', '2'],
        formatter: 'currency',
        path: 'order.total',
      },
    })
    expect(wrapper.findAllComponents({ name: 'TInputNumber' })).toHaveLength(1)
    expect(wrapper.findAllComponents({ name: 'TSelect' })).toHaveLength(4)
    expect(
      wrapper.get('[data-component="variable-formatter__examples"]').text(),
    ).toContain('¥1,234.50')
  })

  it('switches decimal modes, updates the preview and keeps the currency symbol', async () => {
    const wrapper = mountFormatterEditor(
      { args: ['$', '2'], formatter: 'currency', path: 'order.total' },
      'number',
    )
    const mode = wrapper
      .get('[data-component="decimal-display-fields"]')
      .getComponent({ name: 'TSelect' })
    mode.vm.$emit('change', 'maximum')
    await nextTick()
    const variable = {
      args: ['$', '2', '0'],
      formatter: 'currency',
      path: 'order.total',
    }
    expect(wrapper.emitted('update:variable')?.at(-1)).toEqual([variable])
    await wrapper.setProps({ variable })
    expect(
      wrapper.get('[data-component="variable-formatter__examples"]').text(),
    ).toContain('$1,234.5')

    mode.vm.$emit('change', 'range')
    await nextTick()
    expect(wrapper.find('input[aria-label="最少"]').exists()).toBe(true)
    expect(wrapper.find('input[aria-label="最多"]').exists()).toBe(true)

    mode.vm.$emit('change', 'unlimited')
    await nextTick()
    const unlimited = { ...variable, args: ['$', 'all'] }
    expect(wrapper.emitted('update:variable')?.at(-1)).toEqual([unlimited])
    await wrapper.setProps({ variable: unlimited })
    expect(wrapper.findComponent({ name: 'TInputNumber' }).exists()).toBe(false)

    wrapper
      .getComponent({ name: 'TSwitch' })
      .vm.$emit('update:modelValue', false)
    await nextTick()
    expect(wrapper.emitted('update:variable')?.at(-1)).toEqual([
      { ...variable, args: ['$', 'all', '', 'false'] },
    ])
  })

  it.each([
    { args: ['2'], inputs: 1, mode: 'fixed' },
    { args: ['4', '0'], inputs: 1, mode: 'maximum' },
    { args: ['4', '2'], inputs: 2, mode: 'range' },
    { args: ['all', '2'], inputs: 2, mode: 'range' },
    { args: ['all'], inputs: 0, mode: 'unlimited' },
  ])(
    'reopens number:$args in $mode mode without writing it back',
    ({ args, inputs, mode }) => {
      const wrapper = mountFormatterEditor(
        { args, formatter: 'number', path: 'order.total' },
        'number',
      )
      const fields = wrapper.get('[data-component="decimal-display-fields"]')
      expect(fields.getComponent({ name: 'TSelect' }).props('modelValue')).toBe(
        mode,
      )
      expect(fields.findAllComponents({ name: 'TInputNumber' })).toHaveLength(
        inputs,
      )
      expect(wrapper.emitted('update:variable')).toBeUndefined()
    },
  )

  it('flags an incompatible existing formatter without offering it', () => {
    const wrapper = mountFormatterEditor(
      { args: [], formatter: 'upper', path: 'order.total' },
      'number',
    )

    expect(wrapper.text()).toContain('当前格式不适用于该字段类型')
    expect(wrapper.getComponent({ name: 'TSelect' }).props('modelValue')).toBe(
      undefined,
    )
  })
})
