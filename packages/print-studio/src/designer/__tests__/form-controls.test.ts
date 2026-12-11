import type { VueWrapper } from '@vue/test-utils'

import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { Alert, ColorPicker, RadioGroup, Select } from 'tdesign-vue-next'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { h, nextTick } from 'vue'

import type { InspectorSection } from '../../core/types'

import { ErrorBoundary } from '../../components/error-fallback'
// @vitest-environment jsdom
import { registerBuiltinElements } from '../../elements'
import { qrcodeElement } from '../../elements/definitions/qrcode-element'
import { tableElement } from '../../elements/definitions/table-element'
import ToolOptionField from '../components/bars/tool-option-field.vue'
import { findSettingsDestinations } from '../components/dialogs/settings-destinations'
import FieldBoolean from '../components/fields/field-boolean.vue'
import FieldColor from '../components/fields/field-color.vue'
import FieldImage from '../components/fields/field-image.vue'
import FieldTableBorders from '../components/fields/field-table-borders.vue'
import FieldTable from '../components/fields/field-table.vue'
import DesignerFieldGroup from '../components/forms/designer-field-group.vue'
import DesignerField from '../components/forms/designer-field.vue'
import { registerInspectorControl } from '../components/forms/inspector-schema'
import InspectorField from '../components/panels/inspector-field.vue'
import FormBlock from '../components/ui/form-block.vue'
import HintText from '../components/ui/hint-text.vue'
import { getEditorContext } from '../context/editor-context'
import { errorHandlingPlugin } from '../plugins/error-handling'
import { tdesignFormsPlugin } from '../plugins/tdesign-forms'

registerBuiltinElements()

const ctx = getEditorContext()
const wrappers: VueWrapper[] = []
let pinia: ReturnType<typeof createPinia>
let disposeForms: (() => void) | void
let disposeErrors: (() => void) | void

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
  disposeErrors?.()
  disposeErrors = undefined
  disposePinia(pinia)
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('designer form controls', () => {
  it('collects subpage search results from the registered control and removes them on disposal', () => {
    const node = ctx.store().element.add('text')
    if (!node) {
      throw new Error('Missing text element')
    }
    const sections: InspectorSection[] = [
      {
        fields: [{ key: 'fontFamily', label: '字体', type: 'string' }],
        title: '文本',
      },
    ]
    const search = () =>
      findSettingsDestinations(sections, node, ctx.elements, 'Advanced Font')
    const unregister = registerInspectorControl(
      'string',
      () => {
        return { field: 'value', type: 'input' }
      },
      (_field, _node, _elements, matches) => {
        return matches('Font — Advanced')
          ? [{ label: 'Font — Advanced', path: ['font', 'advanced'] }]
          : []
      },
    )
    try {
      expect(search()).toEqual({
        delegated: new Set(sections),
        entries: [
          {
            destination: { fieldKey: 'fontFamily', path: ['font', 'advanced'] },
            label: '文本 › Font — Advanced',
            section: sections[0],
          },
        ],
      })
    } finally {
      unregister()
    }
    expect(search().entries).toEqual([])
  })

  it('restores an invalid number on blur and shows the form item error', async () => {
    const store = ctx.store()
    const node = store.element.add('text')
    if (!node) {
      throw new Error('Missing text element')
    }
    const original = node.props.fontSize
    const wrapper = mount(InspectorField, {
      props: {
        field: {
          key: 'fontSize',
          label: '字号',
          max: 40,
          min: 4,
          type: 'number',
        },
        node,
        onCommit: store.history.commit,
      },
    })
    wrappers.push(wrapper)
    const input = wrapper.get('input')
    await input.setValue('100')
    expect(node.props.fontSize).toBe(original)
    await input.trigger('blur')
    await flushPromises()
    expect((wrapper.get('input').element as HTMLInputElement).value).toBe(
      String(original),
    )
    expect(wrapper.get('.t-tips.t-is-error [role="alert"]').text()).toContain(
      '小于或等于 40',
    )
    expect(node.props.fontSize).toBe(original)

    await wrapper.get('input').setValue('24')
    await wrapper.get('input').trigger('blur')
    await flushPromises()
    expect(node.props.fontSize).toBe(24)
    expect(wrapper.get('.t-form__item').text()).not.toContain('小于或等于 40')
  })

  it('preserves each selected value when a batch number is invalid', async () => {
    const store = ctx.store()
    const first = store.element.add('text')
    const second = store.element.add('text')
    if (!first || !second) {
      throw new Error('Missing text elements')
    }
    store.element.updateProps(second.id, { fontSize: 30 })
    const previous = [first.props.fontSize, second.props.fontSize]
    const wrapper = mount(InspectorField, {
      props: {
        field: { key: 'fontSize', label: '字号', min: 4, type: 'number' },
        node: first,
        nodes: [first, second],
      },
    })
    wrappers.push(wrapper)
    await wrapper.get('input').setValue('1')
    await wrapper.get('input').trigger('blur')
    await flushPromises()
    expect([first.props.fontSize, second.props.fontSize]).toEqual(previous)
    expect(wrapper.get('.t-form__item').text()).toContain('大于或等于 4')
    expect((wrapper.get('input').element as HTMLInputElement).value).toBe('')
  })

  it('clears rejected drafts when the target selection changes', async () => {
    const store = ctx.store()
    const first = store.element.add('text')
    const second = store.element.add('text')
    if (!first || !second) {
      throw new Error('Missing text elements')
    }
    const wrapper = mount(InspectorField, {
      props: {
        field: { key: 'fontSize', label: '字号', min: 4, type: 'number' },
        node: first,
      },
    })
    wrappers.push(wrapper)
    await wrapper.get('input').setValue('1')
    await wrapper.get('input').trigger('blur')
    expect(wrapper.get('[role="alert"]').text()).toContain('大于或等于 4')

    await wrapper.setProps({ node: second })
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(wrapper.get('input').element.value).toBe(
      String(second.props.fontSize),
    )
  })

  it('shows an invalid tool option error without changing its element', async () => {
    const store = ctx.store()
    const node = store.element.add('text')
    if (!node) {
      throw new Error('Missing text element')
    }
    const original = node.props.fontSize
    const wrapper = mount(ToolOptionField, {
      props: {
        defaults: false,
        field: {
          key: 'fontSize',
          label: '字号',
          max: 40,
          min: 4,
          type: 'number',
        },
        node,
        nodes: [node],
      },
    })
    wrappers.push(wrapper)
    await wrapper.get('input').setValue('100')
    await wrapper.get('input').trigger('blur')
    await flushPromises()
    expect(node.props.fontSize).toBe(original)
    expect((wrapper.get('input').element as HTMLInputElement).value).toBe(
      String(original),
    )
    expect(wrapper.get('.t-tips.t-is-error').text()).toContain('小于或等于 40')
  })

  it('restores invalid QR content and reports its validation feedback', async () => {
    const store = ctx.store()
    const node = store.element.add('qrcode')
    const field = qrcodeElement.inspectorSections[0].fields.find(
      (item) => item.key === 'value',
    )
    if (!node || !field) {
      throw new Error('Missing QR field')
    }
    const original = node.props.value
    const wrapper = mount(InspectorField, { props: { field, node } })
    wrappers.push(wrapper)
    const editor = wrapper.get('[contenteditable="true"]')
    editor.element.textContent = ''
    await editor.trigger('input')
    await editor.trigger('blur')
    await flushPromises()
    expect(node.props.value).toBe(original)
    expect(wrapper.get('.t-tips.t-is-error').text()).toContain('请输入编码内容')
    expect(wrapper.get('[contenteditable="true"]').text()).toContain(
      String(original),
    )
  })

  it('renders hint text as a non-closable alert with the matching theme', async () => {
    const wrapper = mount(HintText, { props: { text: 'Hint' } })
    wrappers.push(wrapper)

    const alert = wrapper.getComponent(Alert)
    expect(alert.props('theme')).toBe('info')
    expect(alert.props('closeBtn')).toBe(false)
    expect(alert.find('.t-alert__close').exists()).toBe(false)
    expect(alert.text()).toBe('Hint')

    await wrapper.setProps({ text: 'Error', variant: 'danger' })
    expect(alert.props('theme')).toBe('error')
    expect(alert.text()).toBe('Error')

    await wrapper.setProps({ variant: 'accent' })
    expect(alert.props('theme')).toBe('info')

    const slotted = mount(HintText, {
      slots: { default: '<span>Slotted hint</span>' },
    })
    wrappers.push(slotted)
    expect(slotted.getComponent(Alert).get('span').text()).toBe('Slotted hint')
  })

  it('previews the current color without an icon covering the swatch', async () => {
    const wrapper = mount(FieldColor, {
      props: { allowNone: true, modelValue: '#ff0000' },
    })
    wrappers.push(wrapper)

    const swatch = wrapper.get('[data-test-part="field-color__swatch"]')
    const fill = wrapper.get('[data-test-part="field-color__fill"]')
    expect(swatch.find('svg').exists()).toBe(false)
    expect(fill.attributes('style')).toContain(
      'background-color: rgb(255, 0, 0)',
    )

    await wrapper.setProps({ modelValue: 'rgba(0, 128, 255, 0.5)' })
    expect(fill.attributes('style')).toContain('rgba(0, 128, 255, 0.5)')

    await wrapper.setProps({ modelValue: 'transparent' })
    expect(fill.attributes('style')).toContain('background-color: transparent')

    await wrapper.setProps({ modelValue: '#ff0000' })
    await wrapper.get('button[aria-label="无颜色（透明）"]').trigger('click')
    expect(wrapper.emitted('update:modelValue')).toEqual([['transparent']])
    expect(wrapper.emitted('commit')).toHaveLength(1)
  })

  it('only edits colors inside the picker and commits when it closes', async () => {
    const wrapper = mount(FieldColor, {
      props: { modelValue: '#ff0000' },
    })
    wrappers.push(wrapper)

    expect(wrapper.find('input').exists()).toBe(false)
    const picker = wrapper.getComponent(ColorPicker)
    picker.vm.$emit('update:modelValue', '#00ff00')
    expect(wrapper.emitted('update:modelValue')).toEqual([['#00ff00']])
    expect(wrapper.emitted('commit')).toBeUndefined()
    picker
      .props('popupProps')
      ?.onVisibleChange?.(false, { trigger: 'trigger-element-click' })
    await nextTick()
    expect(wrapper.emitted('commit')).toHaveLength(1)
  })

  it.each(['#123456', 'rgba(0, 128, 255, 0.5)', 'transparent'])(
    'copies %s without editing or committing the color',
    async (color) => {
      const writeText = vi.fn().mockResolvedValue(undefined)
      vi.stubGlobal('navigator', { clipboard: { writeText } })
      const wrapper = mount(FieldColor, { props: { modelValue: color } })
      wrappers.push(wrapper)

      await wrapper.get('button[aria-label="复制颜色"]').trigger('click')
      await flushPromises()
      expect(writeText).toHaveBeenCalledExactlyOnceWith(color)
      expect(wrapper.emitted('update:modelValue')).toBeUndefined()
      expect(wrapper.emitted('commit')).toBeUndefined()
    },
  )

  it.each([
    { modelValue: '#ff0000', resetValue: '#222222' },
    { modelValue: 'transparent', resetValue: '#ffffff' },
    { modelValue: '#ff0000', resetValue: '' },
  ])('resets $modelValue to $resetValue in one edit', async (props) => {
    const wrapper = mount(FieldColor, { props })
    wrappers.push(wrapper)

    await wrapper.get('button[aria-label="重置颜色"]').trigger('click')
    expect(wrapper.emitted('update:modelValue')).toEqual([[props.resetValue]])
    expect(wrapper.emitted('commit')).toHaveLength(1)
  })

  it.each(['denied', 'unavailable', 'synchronous'] as const)(
    'reports %s clipboard failures without replacing the designer',
    async (failure) => {
      const cause = new Error('Clipboard denied')
      const writeText = vi.fn().mockRejectedValue(cause)
      if (failure === 'synchronous') {
        writeText.mockImplementation(() => {
          throw cause
        })
      }
      vi.stubGlobal('navigator', {
        clipboard: failure === 'unavailable' ? undefined : { writeText },
      })
      vi.spyOn(console, 'warn').mockImplementation(() => {})
      disposeErrors = errorHandlingPlugin.setup(ctx)
      const capture = vi.spyOn(ctx.errors, 'capture')
      const toast = vi.spyOn(ctx.store().ui, 'toast')
      const errorHandler = vi.fn()
      const wrapper = mount(ErrorBoundary, {
        global: { config: { errorHandler } },
        props: { runtime: ctx.errors },
        slots: {
          default: () => h(FieldColor, { modelValue: '#123456' }),
          fallback: () => h('div', '设计器暂时无法使用'),
        },
      })
      wrappers.push(wrapper)

      await wrapper.get('button[aria-label="复制颜色"]').trigger('click')
      await flushPromises()
      expect(capture).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          cause: failure === 'unavailable' ? expect.any(TypeError) : cause,
          name: 'DesignerException',
          userMessage: '颜色复制失败，请检查剪贴板权限',
        }),
        { info: 'native event handler', source: 'vue.boundary' },
      )
      expect(errorHandler).not.toHaveBeenCalled()
      expect(toast).toHaveBeenCalledExactlyOnceWith(
        '颜色复制失败，请检查剪贴板权限',
        'error',
      )
      expect(wrapper.text()).not.toContain('设计器暂时无法使用')
      const field = wrapper.getComponent(FieldColor)
      expect(field.emitted('update:modelValue')).toBeUndefined()
      expect(field.emitted('commit')).toBeUndefined()

      vi.stubGlobal('navigator', {
        clipboard: { writeText: vi.fn().mockResolvedValue(undefined) },
      })
      await wrapper.get('button[aria-label="复制颜色"]').trigger('click')
      await flushPromises()
      expect(toast).toHaveBeenCalledTimes(2)
      await wrapper.get('button[aria-label="重置颜色"]').trigger('click')
      expect(field.emitted('commit')).toHaveLength(1)
    },
  )

  it('disables copying an empty color', () => {
    const wrapper = mount(FieldColor, { props: { modelValue: '' } })
    wrappers.push(wrapper)

    expect(
      wrapper.get('button[aria-label="复制颜色"]').attributes('disabled'),
    ).toBeDefined()
  })

  it('resets an inspector color to its registered default and supports undo', async () => {
    const store = ctx.store()
    const node = store.element.add('text')
    if (!node) {
      throw new Error('Missing text element')
    }
    const defaultColor = node.props.color
    store.element.updateProps(node.id, { color: '#ff0000' })
    store.history.reset()
    const wrapper = mount(InspectorField, {
      props: {
        field: { key: 'color', label: '颜色', type: 'color' },
        node,
        onCommit: function () {
          store.history.commit()
        },
      },
    })
    wrappers.push(wrapper)

    await wrapper.get('button[aria-label="重置颜色"]').trigger('click')
    expect(node.props.color).toBe(defaultColor)
    store.history.undo()
    expect(store.element.get(node.id)?.props.color).toBe('#ff0000')
  })

  it('places data source selection above the column editor without trailing hints', async () => {
    const store = ctx.store()
    const node = store.element.add('table')
    const field = tableElement.inspectorSections
      ?.flatMap((section) => {
        return section.fields
      })
      .find((candidate) => {
        return candidate.key === 'columns'
      })
    if (!node || !field) {
      throw new Error('Missing table column field')
    }
    const wrapper = mount(InspectorField, {
      global: { stubs: { BindingPicker: true } },
      props: { field, node },
    })
    wrappers.push(wrapper)

    expect(
      wrapper
        .findAll('[data-component="designer-field__actions"]')
        .every((actions) => {
          return (
            actions.element.closest('[data-test-part="field-table"]') !== null
          )
        }),
    ).toBe(true)
    const toolbar = wrapper.get('[data-test-part="table-data-source"]')
    expect(toolbar.text()).toContain('数据来源')
    expect(toolbar.findComponent(FieldTable).exists()).toBe(false)
    expect(wrapper.findComponent(FieldTable).exists()).toBe(true)

    toolbar.getComponent({ name: 'TRadioGroup' }).vm.$emit('change', 'dynamic')
    await nextTick()
    const picker = wrapper.getComponent({ name: 'binding-picker' })
    expect(picker.props('mode')).toBe('collection')
    picker.vm.$emit('apply', 'data.items')
    await nextTick()

    expect(node.bindings?.rows).toBe('data.items')
    expect(toolbar.text()).toContain('data.items')
    expect(
      wrapper.find('[data-test-part="inspector-field__hints"]').exists(),
    ).toBe(false)
    expect(wrapper.findComponent({ name: 'binding-picker' }).exists()).toBe(
      false,
    )
    expect(wrapper.emitted('commit')).toHaveLength(1)
  })

  it.each(['group', 'inset'] as const)(
    'keeps %s fields editable and honors visibility and help',
    async (presentation) => {
      const store = ctx.store()
      const node = store.element.add('table')
      const field = tableElement.inspectorSections
        ?.flatMap((section) => {
          return section.fields
        })
        .find((item) => item.key === 'borders')
      if (!node || !field) {
        throw new Error('Missing table border field')
      }
      const wrapper = mount(InspectorField, {
        props: {
          field: {
            ...field,
            controlProps: { sideMode: 'headerBottom' },
            help: 'Border help',
            key: 'borders.headerBottom',
            presentation,
            showIf: (props) => props.headerVisible !== false,
            stacked: false,
          },
          node,
        },
      })
      wrappers.push(wrapper)

      const group = wrapper.getComponent(DesignerFieldGroup)
      expect(group.props('variant')).toBe(
        presentation === 'inset' ? 'inset' : 'plain',
      )
      expect(group.get('legend').text()).toBe(field.label)
      expect(group.getComponent(HintText).text()).toBe('Border help')
      const controls = wrapper.getComponent(FieldTableBorders)
      controls.vm.$emit('update:modelValue', {
        color: '#123456',
        style: 'solid',
        width: 2,
      })
      controls.vm.$emit('commit')
      await nextTick()
      expect(node.props.borders).toMatchObject({
        headerBottom: {
          color: '#123456',
          style: 'solid',
          width: 2,
        },
      })
      expect(wrapper.emitted('commit')).toHaveLength(1)

      store.element.updateProps(node.id, { headerVisible: false })
      await nextTick()
      expect(wrapper.findComponent(DesignerFieldGroup).exists()).toBe(false)
    },
  )

  it('only gives the preset controls a subsection title', () => {
    const wrapper = mount(FieldTableBorders, { props: { presets: true } })
    wrappers.push(wrapper)
    expect(
      wrapper.findAllComponents(FormBlock).map((section) => {
        return [section.props('title'), section.props('variant')]
      }),
    ).toEqual([['快捷边框预设', 'subsection']])
    expect(
      wrapper.get('[data-part="field-borders__group"]').text(),
    ).not.toContain('边线微调')
  })

  it('edits each border scope through one group and keeps single-side controls compact', () => {
    const wrapper = mount(FieldTableBorders)
    wrappers.push(wrapper)
    expect(wrapper.findComponent(FormBlock).exists()).toBe(false)
    expect(
      wrapper
        .get('[data-part="field-borders__group"]')
        .findAll('[data-part="settings-field-row"]'),
    ).toHaveLength(2)
    expect(
      wrapper
        .findAllComponents(DesignerField)
        .map((field) => field.props('label')),
    ).toEqual(['边框模式', '边线范围', '线型', '粗细', '颜色'])
    expect(wrapper.find('.field-borders__label').exists()).toBe(false)
    expect(
      wrapper.findAllComponents(DesignerField).every((field) => {
        return (
          field.props('labelWidth') === undefined &&
          Boolean(field.props('label'))
        )
      }),
    ).toBe(true)

    const single = mount(FieldTableBorders, {
      props: { sideMode: 'headerBottom' },
    })
    wrappers.push(single)
    expect(single.findComponent(FormBlock).exists()).toBe(false)
    expect(single.findAllComponents(DesignerField)).toHaveLength(3)
    expect(
      single
        .findAllComponents(DesignerField)
        .map((field) => field.props('label')),
    ).toEqual(['线型', '粗细', '颜色'])
  })

  it('switches between inherited and independent table borders', async () => {
    const wrapper = mount(FieldTableBorders, {
      props: { inheritable: true },
    })
    wrappers.push(wrapper)

    const mode = wrapper.getComponent(RadioGroup)
    expect(mode.text()).toContain('跟随表格')
    expect(mode.text()).toContain('独立设置')
    expect(mode.props('modelValue')).toBe('inherit')
    expect(wrapper.find('[data-part="field-borders__group"]').exists()).toBe(
      false,
    )

    mode.vm.$emit('update:modelValue', 'custom')
    const independentBorders = wrapper.emitted('update:modelValue')?.[0]?.[0]
    expect(independentBorders).toMatchObject({ mode: 'all' })
    expect(wrapper.emitted('commit')).toHaveLength(1)

    await wrapper.setProps({ modelValue: independentBorders })
    expect(mode.props('modelValue')).toBe('custom')
    expect(wrapper.find('[data-part="field-borders__group"]').exists()).toBe(
      true,
    )

    mode.vm.$emit('update:modelValue', 'inherit')
    expect(wrapper.emitted('update:modelValue')?.[1]).toEqual([undefined])
    expect(wrapper.emitted('commit')).toHaveLength(2)
    await wrapper.setProps({ modelValue: undefined })
    expect(wrapper.find('[data-part="field-borders__group"]').exists()).toBe(
      false,
    )
  })

  it.each(['string', 'textarea'] as const)(
    'previews %s edits and commits one undoable change on blur',
    async (type) => {
      const store = ctx.store()
      const node = store.element.add('text')
      if (!node) {
        throw new Error('Missing text element')
      }
      const original = node.props.text
      store.history.reset()
      const commit = vi.fn(() => {
        store.history.commit()
      })
      const wrapper = mount(InspectorField, {
        props: {
          field: { key: 'text', label: '内容', type },
          node,
          onCommit: commit,
        },
      })
      wrappers.push(wrapper)

      const input = wrapper.get(type === 'textarea' ? 'textarea' : 'input')
      await input.setValue('First edit')
      await input.setValue('Final edit')
      expect(node.props.text).toBe('Final edit')
      expect(commit).not.toHaveBeenCalled()
      expect(store.history.canUndo).toBe(false)

      await input.trigger('blur')
      expect(commit).toHaveBeenCalledOnce()
      store.history.undo()
      expect(store.element.get(node.id)?.props.text).toBe(original)
    },
  )

  it('previews number edits and commits one undoable change on blur', async () => {
    const store = ctx.store()
    const node = store.element.add('text')
    if (!node) {
      throw new Error('Missing text element')
    }
    const original = node.props.fontSize
    store.history.reset()
    const commit = vi.fn(() => {
      store.history.commit()
    })
    const wrapper = mount(InspectorField, {
      props: {
        field: {
          key: 'fontSize',
          label: '字号',
          min: 1,
          type: 'number',
          unit: 'px',
        },
        node,
        onCommit: commit,
      },
    })
    wrappers.push(wrapper)

    const input = wrapper.get('input')
    await input.setValue('18')
    await input.setValue('24')
    expect(node.props.fontSize).toBe(24)
    expect(commit).not.toHaveBeenCalled()
    expect(store.history.canUndo).toBe(false)
    expect(wrapper.text()).toContain('px')

    await input.trigger('blur')
    expect(commit).toHaveBeenCalledOnce()
    store.history.undo()
    expect(store.element.get(node.id)?.props.fontSize).toBe(original)
  })

  it('commits select changes after writing the new value to the element', async () => {
    const store = ctx.store()
    const node = store.element.add('text')
    if (!node) {
      throw new Error('Missing text element')
    }
    const original = node.props.textAlign
    store.history.reset()
    const commit = vi.fn(() => {
      store.history.commit()
    })
    const wrapper = mount(InspectorField, {
      props: {
        field: {
          key: 'textAlign',
          label: '对齐',
          options: [
            { label: '左对齐', value: 'left' },
            { label: '居中', value: 'center' },
          ],
          type: 'select',
        },
        node,
        onCommit: commit,
      },
    })
    wrappers.push(wrapper)

    const control = wrapper.getComponent(Select)
    control.vm.$emit('update:modelValue', 'center')
    expect(node.props.textAlign).toBe('center')
    expect(commit).not.toHaveBeenCalled()
    control.props('onChange')?.('center', {
      selectedOptions: [{ label: '居中', value: 'center' }],
      trigger: 'check',
    })
    await nextTick()

    expect(node.props.textAlign).toBe('center')
    expect(commit).toHaveBeenCalledOnce()
    store.history.undo()
    expect(store.element.get(node.id)?.props.textAlign).toBe(original)
  })

  it('keeps column and row structures aligned when adding and deleting columns', async () => {
    const initial = {
      columns: [{ title: 'Name', width: 1 }],
      rows: [['Sample']],
    }
    const wrapper = mount(FieldTable, {
      props: {
        'onUpdate:propsObject': function (value) {
          void wrapper.setProps({ propsObject: value })
        },
        propsObject: initial,
        tableMode: 'columns',
      },
    })
    wrappers.push(wrapper)

    await wrapper.get('button.t-size-full-width').trigger('click')
    await nextTick()
    expect(wrapper.props('propsObject').rows).toEqual([['Sample', '']])
    expect(initial.columns).toHaveLength(1)
    expect(initial.rows).toEqual([['Sample']])

    await wrapper.get('button[aria-label="删除列"]').trigger('click')
    await nextTick()
    expect(wrapper.props('propsObject').rows).toEqual([['']])
    expect(wrapper.props('propsObject').columns).toHaveLength(1)
    expect(wrapper.emitted('commit')).toHaveLength(2)
  })

  it.each(['click', 'Enter', 'Space'])(
    'commits switch changes via %s after writing the new value to the element',
    async (interaction) => {
      const store = ctx.store()
      const node = store.element.add('text')
      if (!node) {
        throw new Error('Missing text element')
      }
      store.history.reset()
      const wrapper = mount(InspectorField, {
        props: {
          field: { key: 'autoHeight', label: '自动高度', type: 'boolean' },
          node,
          onCommit: function () {
            store.history.commit()
          },
        },
      })
      wrappers.push(wrapper)

      await nextTick()
      const control = wrapper.get('[role="switch"]')
      if (interaction === 'click') {
        await control.trigger('click')
      } else {
        const key = interaction === 'Space' ? ' ' : interaction
        await control.trigger('keydown', { code: interaction, key })
        await control.trigger('keyup', { code: interaction, key })
      }
      expect(node.props.autoHeight).toBe(true)
      expect(control.attributes('aria-checked')).toBe('true')
      store.history.undo()
      expect(store.element.get(node.id)?.props.autoHeight).toBe(false)
    },
  )

  it.each(['disabled', 'readonly'] as const)(
    'prevents edits when the switch is %s',
    async (state) => {
      const wrapper = mount(FieldBoolean, {
        props: { modelValue: false, [state]: true },
      })
      wrappers.push(wrapper)
      await nextTick()
      const control = wrapper.get('[role="switch"]')
      expect(control.attributes('tabindex')).toBe('-1')
      await control.trigger('click')
      await control.trigger('keydown', { code: 'Space', key: ' ' })
      await control.trigger('keyup', { code: 'Space', key: ' ' })
      expect(wrapper.emitted('update:modelValue')).toBeUndefined()
      expect(wrapper.emitted('commit')).toBeUndefined()
    },
  )

  it('commits clearing an image so the inspector can record its history', async () => {
    const wrapper = mount(FieldImage, {
      props: { modelValue: 'https://example.com/image.png' },
    })
    wrappers.push(wrapper)
    await wrapper.get('button.t-button--theme-danger').trigger('click')
    expect(wrapper.emitted('update:modelValue')).toEqual([['']])
    expect(wrapper.emitted('commit')).toHaveLength(1)
  })

  it('reports image read failures through the error runtime without editing or committing', async () => {
    const cause = new DOMException('Read failed', 'NotReadableError')
    const reader = {
      error: cause,
      onerror: undefined as (() => void) | undefined,
      onload: undefined as (() => void) | undefined,
      readAsDataURL: vi.fn(),
      result: null,
    }
    vi.stubGlobal(
      'FileReader',
      class {
        constructor() {
          return reader
        }
      },
    )
    disposeErrors = errorHandlingPlugin.setup(ctx)
    const capture = vi.spyOn(ctx.errors, 'capture')
    const toast = vi.spyOn(ctx.store().ui, 'toast')
    const errorHandler = vi.fn((error: unknown) => {
      void ctx.errors.capture(error, { source: 'vue' })
    })
    const wrapper = mount(FieldImage, {
      global: { config: { errorHandler } },
      props: { modelValue: 'original.png' },
    })
    wrappers.push(wrapper)
    const file = new File(['image'], 'broken.png', { type: 'image/png' })
    const input = wrapper.get('input[type="file"]')
    Object.defineProperty(input.element, 'files', { value: [file] })

    await input.trigger('change')
    expect(reader.readAsDataURL).toHaveBeenCalledExactlyOnceWith(file)
    expect(reader.onerror).toBeTypeOf('function')
    reader.onerror?.()
    await flushPromises()

    expect(capture).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        cause,
        name: 'DesignerException',
        userMessage: expect.stringContaining(file.name),
      }),
      { source: 'fieldImage.upload' },
    )
    expect(toast).toHaveBeenCalledExactlyOnceWith(
      expect.stringContaining(file.name),
      'error',
    )
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
    expect(wrapper.emitted('commit')).toBeUndefined()
  })

  it('commits a successfully read image once', async () => {
    const wrapper = mount(FieldImage, { props: { modelValue: '' } })
    wrappers.push(wrapper)
    const file = new File(['image'], 'image.png', { type: 'image/png' })
    const input = wrapper.get('input[type="file"]')
    Object.defineProperty(input.element, 'files', { value: [file] })
    const loaded = new Promise<void>((resolve) => {
      wrapper.setProps({ onCommit: resolve })
    })

    await input.trigger('change')
    await loaded

    expect(wrapper.emitted('update:modelValue')).toEqual([
      ['data:image/png;base64,aW1hZ2U='],
    ])
    expect(wrapper.emitted('commit')).toHaveLength(1)
  })
})
