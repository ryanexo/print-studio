import type { VueWrapper } from '@vue/test-utils'

import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { Dropdown } from 'tdesign-vue-next'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { nextTick, toRaw } from 'vue'

import PopupLayerTooltip from '../../components/popup-layer/popup-layer-tooltip.vue'
import { readInspectorValue } from '../../core/inspector'
// @vitest-environment jsdom
import { registerBuiltinElements } from '../../elements'
import { tableElement } from '../../elements/definitions/table-element'
import {
  resolveTableContinuation,
  updateTableContinuationPresentation,
} from '../../elements/table/table-continuation'
import ElementSettingsWorkspace from '../components/dialogs/element-settings-workspace.vue'
import FieldInheritanceMode from '../components/fields/field-inheritance-mode.vue'
import FieldTableDataSource from '../components/fields/field-table-data-source.vue'
import FieldTableInheritedStyle from '../components/fields/field-table-inherited-style.vue'
import FieldTableStructure from '../components/fields/field-table-structure.vue'
import FieldTable from '../components/fields/field-table.vue'
import FieldTableColumnStyle from '../components/fields/field-table/field-table-column-style.vue'
import FieldTableMergeRules from '../components/fields/field-table/field-table-merge-rules.vue'
import { createInspectorSchema } from '../components/forms/inspector-schema'
import TableInspectorControl from '../components/forms/table-inspector-control.vue'
import InspectorField from '../components/panels/inspector-field.vue'
import VariableTextField from '../components/variable-text/variable-text-field.vue'
import { getEditorContext } from '../context/editor-context'
import { tdesignFormsPlugin } from '../plugins/tdesign-forms'

registerBuiltinElements()

const ctx = getEditorContext()
const wrappers: VueWrapper[] = []
let pinia: ReturnType<typeof createPinia>
let disposeForms: (() => void) | void

function mountStructure() {
  const node = ctx.store().element.add('table')
  const field = tableElement.inspectorSections
    .flatMap((section) => {
      return section.fields
    })
    .find((entry) => {
      return entry.key === 'columns'
    })
  if (!node || !field) {
    throw new Error('Missing table structure field')
  }
  // attachTo：jsdom 31 对断开文档的元素返回空计算样式，isVisible 依赖计算样式
  const wrapper = mount(InspectorField, {
    attachTo: document.body,
    attrs: {
      onCommit: function () {
        ctx.store().history.commit()
      },
    },
    global: {
      stubs: {
        BaseDialog: { name: 'BaseDialog', template: '<div><slot /></div>' },
      },
    },
    props: { field, node },
  })
  wrappers.push(wrapper)
  return { editor: wrapper.getComponent(FieldTableStructure), node, wrapper }
}

function mountStructureWorkspace() {
  const node = ctx.store().element.add('table')
  if (!node) {
    throw new Error('Missing table node')
  }
  const wrapper = mount(ElementSettingsWorkspace, {
    attachTo: document.body,
    global: { stubs: { BaseDialog: true } },
    props: {
      modelValue: 'structure',
      node,
      sections: tableElement.inspectorSections,
    },
  })
  wrappers.push(wrapper)
  return { node, wrapper }
}

function getButton(wrapper: Pick<VueWrapper, 'findAll'>, label: string) {
  const button = wrapper.findAll('button').find((entry) => {
    return entry.text() === label
  })
  if (!button) {
    throw new Error(`Missing button: ${label}`)
  }
  return button
}

async function setHeaderValue(
  wrapper: Pick<VueWrapper, 'get'>,
  value: string,
): Promise<void> {
  const editor = wrapper.get('[role="textbox"]')
  editor.element.textContent = value
  await editor.trigger('input')
  await editor.trigger('blur')
}

async function chooseGridAction(
  editor: Pick<VueWrapper, 'findAllComponents'>,
  menu: string,
  value: string,
): Promise<void> {
  const dropdown = editor.findAllComponents(Dropdown).find((entry) => {
    return entry.find(`button[aria-label="${menu}"]`).exists()
  })
  const action = dropdown
    ?.props('options')
    ?.find((entry) => entry.value === value)
  if (!dropdown || !action || action.disabled) {
    throw new Error(`Missing enabled grid action: ${menu} / ${value}`)
  }
  dropdown.props('onClick')?.(action, { e: new MouseEvent('click') })
  await nextTick()
}

beforeEach(() => {
  localStorage.clear()
  pinia = createPinia()
  setActivePinia(pinia)
  ctx.store().document.create()
  disposeForms = tdesignFormsPlugin.setup(ctx)
})

afterEach(() => {
  for (const wrapper of wrappers) {
    wrapper.unmount()
  }
  wrappers.length = 0
  disposeForms?.()
  disposePinia(pinia)
})

describe('table settings', () => {
  it('highlights shared inheritance and clears mixed alignment overrides', async () => {
    const store = ctx.store()
    const first = store.element.add('table')
    const second = store.element.add('table')
    const field = tableElement.inspectorSections
      .flatMap((section) => section.fields)
      .find((entry) => entry.key === 'overflow.messageAlign')
    if (!first || !second || !field) {
      throw new Error('Missing table alignment fixtures')
    }
    const readInheritance = () => {
      return createInspectorSchema(field, () => {}, first, ctx.elements, {
        nodes: [first, second],
      })[0].props
    }

    expect(readInheritance()).toMatchObject({
      inheritance: { effectiveValue: 'left', value: '' },
    })
    store.element.updateProps(second.id, { bodyAlign: 'right' })
    expect(readInheritance()).toMatchObject({
      inheritance: { effectiveValue: undefined, value: '' },
    })

    store.element.updateProps(first.id, {
      overflow: { enabled: true, messageAlign: 'left' },
    })
    store.element.updateProps(second.id, {
      overflow: { enabled: true, messageAlign: 'right' },
    })
    const wrapper = mount(InspectorField, {
      attachTo: document.body,
      props: { field, node: first, nodes: [first, second] },
    })
    wrappers.push(wrapper)
    await getButton(wrapper, '跟随表体').trigger('click')
    expect(readInspectorValue(first, field)).toBe('')
    expect(readInspectorValue(second, field)).toBe('')
  })

  it('shows inherited table values and restores inheritance without writing defaults', async () => {
    const node = ctx.store().element.add('table')
    if (!node) {
      throw new Error('Missing table')
    }
    const fields = tableElement.inspectorSections.flatMap(
      (section) => section.fields,
    )
    const field = fields.find((entry) => entry.key === 'headerFontSize')
    if (!field) {
      throw new Error('Missing header font size')
    }
    const wrapper = mount(InspectorField, {
      attachTo: document.body,
      props: { field, node },
    })
    wrappers.push(wrapper)
    const control = wrapper.getComponent(FieldTableInheritedStyle)
    expect(control.text()).toContain('当前：9')
    expect(node.props.headerFontSize).toBeUndefined()
    ctx.store().element.updateProps(node.id, { fontSize: 14 })
    await nextTick()
    expect(control.text()).toContain('当前：14')
    control
      .getComponent(FieldInheritanceMode)
      .vm.$emit('update:modelValue', false)
    await nextTick()
    expect(node.props.headerFontSize).toBe(14)
    ctx.store().element.updateProps(node.id, { fontSize: 18 })
    await nextTick()
    expect(node.props.headerFontSize).toBe(14)
    control
      .getComponent(FieldInheritanceMode)
      .vm.$emit('update:modelValue', true)
    await nextTick()
    expect(node.props.headerFontSize).toBeUndefined()
    expect(control.text()).toContain('当前：18')
  })

  it('restores invalid inherited style values and displays their error', async () => {
    const node = ctx.store().element.add('table')
    const field = tableElement.inspectorSections
      .flatMap((section) => section.fields)
      .find((entry) => entry.key === 'headerFontSize')
    if (!node || !field) {
      throw new Error('Missing table field')
    }
    const wrapper = mount(InspectorField, { props: { field, node } })
    wrappers.push(wrapper)
    wrapper
      .getComponent(FieldInheritanceMode)
      .vm.$emit('update:modelValue', false)
    await nextTick()
    const original = node.props.headerFontSize
    const input = wrapper.get('.t-input-number input')
    await input.setValue('100')
    await input.trigger('blur')
    await flushPromises()
    expect(node.props.headerFontSize).toBe(original)
    expect(
      (wrapper.get('.t-input-number input').element as HTMLInputElement).value,
    ).toBe(String(original))
    expect(wrapper.get('.t-tips.t-is-error').text()).toContain('小于或等于 60')
  })

  it('restores invalid column widths before committing the table draft', async () => {
    const { node, wrapper } = mountStructure()
    const original = (node.props.columns as { width: number }[])[0].width
    const input = wrapper.get(
      '[data-test-part="field-table__width"] .t-input-number input',
    )
    await input.setValue('0')
    await input.trigger('blur')
    await flushPromises()
    expect((node.props.columns as { width: number }[])[0].width).toBe(original)
    expect(
      (
        wrapper.get(
          '[data-test-part="field-table__width"] .t-input-number input',
        ).element as HTMLInputElement
      ).value,
    ).toBe(String(original))
    expect(
      wrapper
        .get('[data-test-part="field-table__width"] .t-tips.t-is-error')
        .text(),
    ).toContain('大于或等于 0.2')
  })

  it('classifies common styles and shows effective header defaults', () => {
    const node = ctx.store().element.add('table')
    if (!node) {
      throw new Error('Missing table')
    }
    const sections = tableElement.inspectorSections
    expect(new Set(sections.map((section) => section.title)).size).toBe(
      sections.length,
    )

    function findField(key: string) {
      const section = sections.find((entry) =>
        entry.fields.some((field) => field.key === key),
      )
      const field = section?.fields.find((entry) => entry.key === key)
      if (!field || !section) {
        throw new Error('Missing field: ' + key)
      }
      return { field, section }
    }
    for (const key of [
      'fontFamily',
      'fontSize',
      'padding',
      'background',
      'borders',
    ]) {
      expect(findField(key).section.tab).toBe('表格样式')
    }
    for (const key of ['color', 'bodyAlign', 'bodyWrap']) {
      expect(findField(key).section.tab).toBe('表体样式')
    }
    expect(readInspectorValue(node, findField('headerHeightMode').field)).toBe(
      'auto',
    )
    expect(readInspectorValue(node, findField('headerVAlign').field)).toBe(
      'middle',
    )
    expect(readInspectorValue(node, findField('headerWrap').field)).toBe(true)
    expect(readInspectorValue(node, findField('bodyWrap').field)).toBe(true)
    expect(node.props.headerWrap).toBeUndefined()
  })

  it('persists continuation settings that follow the continuation table', () => {
    const source = ctx.store().element.add('table')
    const target = ctx.store().element.add('table')
    if (!source || !target) {
      throw new Error('Missing table')
    }
    source.props.summary = { style: { paddingMm: [1, 2] } }
    source.props.headerFontSize = 20
    source.props.headerBold = false
    const next = updateTableContinuationPresentation(
      target.props,
      'headerFontSize',
      { ...target.props, headerFontSize: undefined },
    )
    const header = updateTableContinuationPresentation(next, 'headerBold', {
      ...next,
      headerBold: undefined,
    })
    const props = updateTableContinuationPresentation(
      header,
      'summary.style.paddingMm',
      {
        ...header,
        summary: { style: { paddingMm: undefined } },
      },
    )
    const saved = JSON.parse(JSON.stringify(props)) as Record<string, unknown>
    const resolved = resolveTableContinuation(source, {
      ...target,
      props: saved,
    })
    expect(resolved.props).toHaveProperty('summary.style.paddingMm', null)
    expect(resolved.props.headerFontSize).toBeNull()
    expect(resolved.props.headerBold).toBeNull()
    const fields = tableElement.inspectorSections.flatMap(
      (section) => section.fields,
    )
    const bold = fields.find((field) => field.key === 'headerBold')
    if (!bold) {
      throw new Error('Missing header bold field')
    }
    expect(readInspectorValue(resolved, bold)).toBe('inherit')
  })

  it('excludes the duplicate preview and generic row binding controls', () => {
    const fields = tableElement.inspectorSections.flatMap((section) => {
      return section.fields
    })
    expect(fields.some((field) => field.key === 'dataPreview')).toBe(false)
    for (const key of ['rows', 'columns']) {
      expect(fields.find((field) => field.key === key)?.binding).toBeUndefined()
    }
  })

  it('commits dynamic data only after selection and keeps switching undoable', async () => {
    const node = ctx.store().element.add('table')
    if (!node) {
      throw new Error('Missing table')
    }
    ctx.store().element.update(node.id, { bindings: { name: 'title' } })
    ctx.store().dataSource.upsert({
      key: 'orders',
      label: '订单',
      sampleData: [{ name: '商品' }],
      schema: [],
      type: 'array',
    })
    const editor = mount(TableInspectorControl, {
      global: { stubs: { BindingPicker: true } },
      props: {
        bindings: node.bindings,
        modelValue: node.props,
        node,
        onCommit() {
          ctx.store().history.commit()
        },
        tableMode: 'structure',
      },
    })
    wrappers.push(editor)
    const sourceEditor = editor.getComponent(FieldTableDataSource)
    const radio = sourceEditor.getComponent({ name: 'TRadioGroup' })
    const originalRows = structuredClone(toRaw(node.props.rows))
    ctx.store().history.reset()
    radio.vm.$emit('change', 'dynamic')
    await nextTick()
    expect(node.bindings?.rows).toBeUndefined()
    expect(ctx.store().history.canUndo).toBe(false)
    sourceEditor.getComponent({ name: 'binding-picker' }).vm.$emit('close')
    await nextTick()
    expect(radio.props('value')).toBe('static')
    expect(node.props.rows).toEqual(originalRows)
    radio.vm.$emit('change', 'dynamic')
    await nextTick()
    const picker = sourceEditor.getComponent({ name: 'binding-picker' })
    expect(picker.props('mode')).toBe('collection')
    expect(picker.props('replaceWarning')).toContain('切回静态数据时恢复')
    picker.vm.$emit('apply', 'orders')
    await nextTick()
    await editor.setProps({ bindings: node.bindings, modelValue: node.props })
    expect(node.bindings).toEqual({ name: 'title', rows: 'orders' })
    expect(node.props.rows).toEqual([])
    expect(editor.find('[data-test-part="table-grid-body"]').exists()).toBe(
      false,
    )
    expect(
      editor.findAll('[data-test-part="table-grid-samples"] tr'),
    ).toHaveLength(2)
    expect(sourceEditor.text()).toContain('订单')
    expect(sourceEditor.text()).toContain('orders')
    expect(editor.text()).not.toContain('行数据绑定：')
    radio.vm.$emit('change', 'static')
    await nextTick()
    expect(node.bindings).toEqual({ name: 'title' })
    expect(node.props.rows).toEqual(originalRows)
    expect(node.props.staticBody).toBeUndefined()
    ctx.store().history.undo()
    expect(ctx.store().element.get(node.id)?.bindings?.rows).toBe('orders')
    ctx.store().history.undo()
    expect(ctx.store().element.get(node.id)?.props.rows).toEqual(originalRows)
  })

  it('keeps row binding pending until sync and restores the original columns in one undo', async () => {
    const store = ctx.store()
    const node = store.element.add('table')
    if (!node) {
      throw new Error('Missing table')
    }
    store.dataSource.upsert({
      key: 'items',
      label: '商品',
      schema: [
        { name: 'product', type: 'string' },
        { name: 'price', type: 'number' },
      ],
      type: 'array',
    })
    const editor = mount(FieldTableDataSource, {
      global: {
        stubs: {
          BaseDialog: { name: 'BaseDialog', template: '<div><slot /></div>' },
          BindingPicker: true,
        },
      },
      props: {
        node,
        onCommit() {
          store.history.commit()
        },
        propsObject: node.props,
      },
    })
    wrappers.push(editor)
    store.history.reset()
    async function chooseSource() {
      editor.getComponent({ name: 'TRadioGroup' }).vm.$emit('change', 'dynamic')
      await nextTick()
      editor.getComponent({ name: 'binding-picker' }).vm.$emit('apply', 'items')
      await nextTick()
      return editor.getComponent({ name: 'BaseDialog' })
    }
    const first = await chooseSource()
    expect(first.text()).toContain('保留 0 列，新增 2 列，移除 3 列')
    first.vm.$emit('close')
    await nextTick()
    expect(node.bindings?.rows).toBeUndefined()
    expect(store.history.canUndo).toBe(false)
    const second = await chooseSource()
    second.vm.$emit('confirm')
    await nextTick()
    expect(node.bindings?.rows).toBe('items')
    expect(node.props.columns).toMatchObject([
      { bind: 'product' },
      { bind: 'price' },
    ])
    store.history.undo()
    expect(store.element.get(node.id)?.props.columns).toHaveLength(3)
    expect(store.element.get(node.id)?.bindings?.rows).toBeUndefined()
    expect(store.history.canUndo).toBe(false)
  })

  it('starts independent header styles from inherited values and resets to inheritance', async () => {
    const { editor, node } = mountStructure()
    await editor
      .get('[data-component="table-structure__column-button"]')
      .trigger('click')
    ctx.store().element.updateProps(node.id, {
      headerBold: false,
      headerFontSize: 16,
      headerPaddingMm: 0,
      headerWrap: false,
    })
    await nextTick()
    const styleEditor = editor.getComponent(FieldTableColumnStyle)
    const toggle = styleEditor.getComponent({ name: 'TRadioGroup' })
    expect(
      styleEditor.find('[data-test-part="table-style-editor__grid"]').exists(),
    ).toBe(false)
    toggle.vm.$emit('update:modelValue', 'custom')
    await nextTick()
    const columns = node.props.columns as { headerStyle?: unknown }[]
    expect(columns[0].headerStyle).toMatchObject({
      bold: false,
      fontSize: 16,
      paddingMm: 0,
      wrap: false,
    })
    expect(columns[1].headerStyle).toBeUndefined()
    expect(
      styleEditor.findAll(
        '[data-test-part="table-style-editor__grid"] > [data-component="designer-field"]',
      ),
    ).toHaveLength(9)
    const size = styleEditor.findAll('.t-input-number input')[0]
    await size.setValue('20')
    await size.trigger('blur')
    await nextTick()
    expect(
      (node.props.columns as { headerStyle?: unknown }[])[0].headerStyle,
    ).toMatchObject({ fontSize: 20 })
    toggle.vm.$emit('update:modelValue', 'inherit')
    await nextTick()
    expect(
      (node.props.columns as { headerStyle?: unknown }[])[0].headerStyle,
    ).toBeUndefined()
    expect(
      styleEditor.find('[data-test-part="table-style-editor__grid"]').exists(),
    ).toBe(false)
  })
  it('defaults all columns to inherited body styles and can reset a customization', async () => {
    const { editor, node } = mountStructure()
    await editor
      .get('[data-component="table-structure__column-button"]')
      .trigger('click')
    const styles = editor.findAllComponents(FieldTableColumnStyle)
    for (const body of styles.filter(
      (style) => style.props('kind') === 'body',
    )) {
      expect(
        body.getComponent({ name: 'TRadioGroup' }).props('modelValue'),
      ).toBe('inherit')
      expect(
        body.find('[data-test-part="table-style-editor__grid"]').exists(),
      ).toBe(false)
    }
    const [, body] = styles
    const mode = body.getComponent({ name: 'TRadioGroup' })
    mode.vm.$emit('update:modelValue', 'custom')
    await nextTick()
    expect(mode.props('modelValue')).toBe('custom')
    expect(
      body.find('[data-test-part="table-style-editor__grid"]').exists(),
    ).toBe(true)

    mode.vm.$emit('update:modelValue', 'inherit')
    await nextTick()
    expect(mode.props('modelValue')).toBe('inherit')
    expect(node.props.columns).toMatchObject([{}, {}, {}])
    expect(
      body.find('[data-test-part="table-style-editor__grid"]').exists(),
    ).toBe(false)
  })

  it('ignores legacy column body fields when deciding inheritance', async () => {
    const { editor, node } = mountStructure()
    await editor
      .get('[data-component="table-structure__column-button"]')
      .trigger('click')
    const columns = (node.props.columns as { align?: string }[]).map(
      (column, index) => {
        return index === 0 ? { ...column, align: 'center' } : column
      },
    )
    ctx.store().element.updateProps(node.id, {
      bodyAlign: 'right',
      columns,
    })
    await nextTick()
    const [, body] = editor.findAllComponents(FieldTableColumnStyle)
    const mode = body.getComponent({ name: 'TRadioGroup' })
    expect(mode.props('modelValue')).toBe('inherit')
    expect(
      body.find('[data-test-part="table-style-editor__grid"]').exists(),
    ).toBe(false)

    mode.vm.$emit('update:modelValue', 'custom')
    await nextTick()
    expect(node.props.columns).toMatchObject([
      { bodyStyle: { align: 'right' } },
      {},
      {},
    ])

    mode.vm.$emit('update:modelValue', 'inherit')
    await nextTick()
    expect((node.props.columns as unknown[])[0]).not.toHaveProperty('bodyStyle')
    expect(mode.props('modelValue')).toBe('inherit')
  })

  it('keeps every summary setting in the summary tab', () => {
    const sections = tableElement.inspectorSections.filter((section) => {
      return section.tab === '汇总行'
    })
    expect(sections.map((section) => section.title)).toEqual([
      '汇总列配置',
      '汇总行排版',
      '汇总行样式',
      '汇总行边框',
    ])
    const summaryFields = sections.flatMap((section) => section.fields)
    expect(summaryFields.map((field) => field.key)).toEqual([
      'summary.enabled',
      'summary',
      'summary.position',
      'summary.scope',
      'summary.style.fontFamily',
      'summary.style.fontSize',
      'summary.style.paddingMm',
      'summary.style.wrap',
      'summary.style.bold',
      'summary.style.color',
      'summary.style.background',
      'summary.borders',
    ])
    expect(
      tableElement.inspectorSections
        .filter((section) => section.tab !== '汇总行')
        .flatMap((section) => section.fields)
        .some(
          (field) =>
            field.key === 'summary' || field.key.startsWith('summary.'),
        ),
    ).toBe(false)
    const summaryField = summaryFields.find((field) => field.key === 'summary')
    expect(summaryField?.label).toBe('')
    expect(summaryField?.showIf?.({ summary: { enabled: false } })).toBe(false)
    expect(summaryField?.showIf?.({ summary: { enabled: true } })).toBe(true)
    const summaryBordersField = summaryFields.find((field) => {
      return field.key === 'summary.borders'
    })
    expect(summaryBordersField?.label).toBe('')
    expect(summaryBordersField?.stacked).toBe(true)
  })

  it('shows text or precision controls for the selected summary method', async () => {
    const editor = mount(FieldTable, {
      props: {
        propsObject: {
          ...tableElement.createProps(),
          summary: {
            columns: { '0': { text: '合计', type: 'text' } },
            enabled: true,
          },
        },
        tableMode: 'summary',
      },
    })
    wrappers.push(editor)
    const columns = editor.findAll(
      '[data-test-part="field-table__summary-column"]',
    )
    expect(columns).toHaveLength(3)
    expect(
      columns[0].get('[data-test-part="field-table__summary-title"]').text(),
    ).toBe('名称')
    expect(editor.get('table thead').text()).toContain('汇总方式')
    expect(
      columns[0].get('[role="textbox"][aria-label="文本内容"]').text(),
    ).toBe('合计')
    expect(columns[0].text()).not.toContain('文本内容')
    expect(
      columns[1].get('[data-component="field-table__summary-fields"]').text(),
    ).toBe('')

    columns[0]
      .getComponent({ name: 'TSelect' })
      .vm.$emit('update:modelValue', 'sum')
    await nextTick()
    expect(columns[0].get('[data-part="summary-precision"]').text()).toContain(
      '小数位数',
    )
    expect(columns[0].find('[data-part="summary-rounding"]').exists()).toBe(
      false,
    )
    expect(editor.emitted('update:propsObject')?.[0][0]).toMatchObject({
      summary: { columns: { '0': { type: 'sum' } } },
    })

    function selects() {
      return columns[0].findAllComponents({ name: 'TSelect' })
    }

    const tooltip = { name: 'TTooltip' }
    const digitsOptions = selects()[1].props('options') as Array<{
      content?: () => ReturnType<typeof import('vue').h>
      value: number | string
    }>
    expect(digitsOptions.map((option) => option.value)).toEqual([
      'auto',
      0,
      1,
      2,
      3,
      4,
      5,
      6,
      7,
      8,
    ])
    const autoTooltip = columns[0].getComponent(tooltip)
    expect(autoTooltip.props('content')).toContain('最多保留 4 位小数')
    expect(autoTooltip.props('disabled')).toBe(false)
    const autoOption = mount({ render: digitsOptions[0].content })
    wrappers.push(autoOption)
    expect(autoOption.getComponent(tooltip).props('content')).toContain(
      '最多保留 4 位小数',
    )
    selects()[1].vm.$emit('update:modelValue', 0)
    await nextTick()
    expect(selects()).toHaveLength(3)
    expect(editor.emitted('update:propsObject')?.at(-1)?.[0]).toMatchObject({
      summary: { columns: { '0': { precision: { digits: 0, rounding: 4 } } } },
    })
    expect(autoTooltip.props('disabled')).toBe(true)
    const roundingOptions = selects()[2].props('options') as Array<{
      class?: string
      content: () => ReturnType<typeof import('vue').h>
      value: number
    }>
    expect(roundingOptions).toHaveLength(9)
    for (const option of roundingOptions) {
      const optionWrapper = mount({ render: option.content })
      wrappers.push(optionWrapper)
      const content = optionWrapper.getComponent(tooltip).props('content')
      expect(content).toContain('舍入后为')
      if (option.value === 2) {
        expect(content).toContain('-123456.25 舍入后为 -123456.2')
      }
      if (option.value === 3) {
        expect(content).toContain('-123456.25 舍入后为 -123456.3')
      }
    }
    selects()[2].vm.$emit('update:modelValue', 1)
    selects()[1].vm.$emit('update:modelValue', 2)
    await nextTick()
    expect(editor.emitted('update:propsObject')?.at(-1)?.[0]).toMatchObject({
      summary: { columns: { '0': { precision: { digits: 2, rounding: 1 } } } },
    })
    selects()[1].vm.$emit('update:modelValue', 'auto')
    await nextTick()
    expect(selects()).toHaveLength(2)
    expect(
      editor.emitted('update:propsObject')?.at(-1)?.[0],
    ).not.toHaveProperty('summary.columns.0.precision')
  })

  it('isolates nested column formats until the edit is submitted', async () => {
    const propsObject = {
      ...tableElement.createProps(),
      columns: [
        {
          align: 'left',
          format: { digits: 2, type: 'number' },
          title: 'Amount',
          width: 1,
        },
      ],
    }
    const editor = mount(FieldTable, {
      props: {
        propsObject: { ...propsObject, rows: [['123.45']] },
        tableMode: 'columns',
      },
    })
    wrappers.push(editor)
    await getButton(editor, '更多列设置').trigger('click')
    const input = editor.get('input[aria-label="小数位数"]')
    await input.setValue('4')
    expect(propsObject.columns[0].format.digits).toBe(2)
    expect(editor.emitted('update:propsObject')).toBeUndefined()
    await input.trigger('blur')
    expect(editor.emitted('update:propsObject')?.[0][0]).toMatchObject({
      columns: [
        {
          format: {
            maxFractionDigits: 4,
            minFractionDigits: 4,
            useGrouping: false,
          },
        },
      ],
    })
    const advanced = editor.get('[data-component="field-table__advanced"]')
    advanced
      .getComponent({ name: 'TSwitch' })
      .vm.$emit('update:modelValue', true)
    await nextTick()
    expect(editor.emitted('update:propsObject')?.at(-1)?.[0]).toMatchObject({
      columns: [
        {
          format: {
            maxFractionDigits: 4,
            minFractionDigits: 4,
            useGrouping: true,
          },
        },
      ],
    })
  })

  it('changes the display independently of the column binding and text format', async () => {
    const column = {
      bind: 'sku',
      format: { type: 'upper' },
      title: 'SKU',
      width: 1,
    }
    const editor = mount(FieldTable, {
      props: { propsObject: { columns: [column] }, tableMode: 'columns' },
    })
    wrappers.push(editor)
    await getButton(editor, '更多列设置').trigger('click')
    const controls = editor.getComponent({ name: 'FieldTableColumnDisplay' })
    controls
      .getComponent({ name: 'TSelect' })
      .vm.$emit('update:modelValue', 'barcode')
    await nextTick()
    expect(editor.emitted('update:propsObject')?.at(-1)?.[0]).toMatchObject({
      columns: [{ ...column, display: { type: 'barcode' } }],
    })
    expect(editor.find('[data-part="column-format"]').exists()).toBe(false)
    controls
      .getComponent({ name: 'TSelect' })
      .vm.$emit('update:modelValue', 'text')
    await nextTick()
    expect(editor.find('[data-part="column-format"]').exists()).toBe(true)
  })

  it('filters formats when a column changes binding or becomes a row number', async () => {
    const store = ctx.store()
    store.dataSource.upsert({
      key: 'order',
      label: '订单',
      sampleData: { items: [] },
      schema: [
        {
          children: [
            { name: 'code', type: 'string' },
            { name: 'price', type: 'number' },
            { name: 'created', type: 'date' },
          ],
          name: 'items',
          type: 'array',
        },
      ],
      type: 'object',
    })
    const editor = mount(FieldTable, {
      props: {
        bindings: { rows: 'order.items' },
        propsObject: {
          columns: [
            { format: { digits: 1, type: 'number' }, title: 'CODE', width: 1 },
          ],
        },
        tableMode: 'columns',
      },
    })
    wrappers.push(editor)
    await getButton(editor, '更多列设置').trigger('click')
    const advanced = editor.get('[data-component="field-table__advanced"]')
    const format = advanced
      .get('[data-part="column-format"]')
      .getComponent({ name: 'TSelect' })
    const bindingInput = editor.get(
      '[data-component="field-table__entry-body"] input[spellcheck="false"]',
    )
    function optionValues() {
      return (format.props('options') as { value: string }[]).map(
        ({ value }) => value,
      )
    }

    expect(optionValues()).toEqual(['none', 'upper', 'lower'])
    expect(advanced.text()).toContain('当前格式不适用于该字段类型')
    expect(
      advanced.find('[data-component="decimal-display-fields"]').exists(),
    ).toBe(false)
    expect(editor.emitted('update:propsObject')).toBeUndefined()

    await bindingInput.setValue('price')
    expect(optionValues()).toEqual([
      'none',
      'number',
      'thousand',
      'currency',
      'accounting',
      'percentage',
    ])
    expect(format.props('modelValue')).toBe('number')
    expect(advanced.text()).not.toContain('当前格式不适用于该字段类型')
    await bindingInput.setValue('created')
    expect(optionValues()).toEqual(['none', 'date'])
    format.vm.$emit('update:modelValue', 'date')
    await nextTick()
    expect(advanced.find('input[placeholder="yyyy-MM-dd"]').exists()).toBe(true)
    expect(editor.emitted('update:propsObject')?.at(-1)?.[0]).toMatchObject({
      columns: [{ bind: 'created', format: { type: 'date' } }],
    })

    const rowNumber = editor.getComponent({ name: 'FieldBoolean' })
    rowNumber.vm.$emit('update:modelValue', true)
    await nextTick()
    expect(editor.find('button[aria-label="从数据源选取字段"]').exists()).toBe(
      false,
    )
    expect(optionValues()).toEqual([
      'none',
      'number',
      'thousand',
      'currency',
      'accounting',
      'percentage',
    ])
  })

  it.each([
    [
      'only numeric',
      [['123'], [''], ['1.25']],
      ['none', 'number', 'thousand', 'currency', 'accounting', 'percentage'],
    ],
    ['only dates', [['2025-03-01'], ['2026-11-19']], ['none', 'date']],
    ['mixed values', [['123'], ['abc']], ['none', 'upper', 'lower']],
    ['empty', [['']], ['none', 'upper', 'lower']],
  ])('limits formats for %s static data', async (_, rows, expected) => {
    const editor = mount(FieldTable, {
      props: {
        propsObject: { columns: [{ title: '产品', width: 1 }], rows },
        tableMode: 'columns',
      },
    })
    wrappers.push(editor)
    await getButton(editor, '更多列设置').trigger('click')
    const format = editor
      .get('[data-part="column-format"]')
      .getComponent({ name: 'TSelect' })
    const options = format.props('options') as { value: string }[]
    expect(options.map(({ value }) => value)).toEqual(expected)
  })

  it('isolates summary entries and resets missing summary state when switching tables', async () => {
    const propsObject = {
      ...tableElement.createProps(),
      summary: {
        columns: { '0': { text: 'Original', type: 'text' } },
        enabled: true,
        position: 'bottom',
        scope: 'lastPage',
      },
    }
    const editor = mount(FieldTable, {
      props: { propsObject, tableMode: 'summary' },
    })
    wrappers.push(editor)
    const input = editor
      .findAllComponents(VariableTextField)
      .find((candidate) => {
        return candidate.props('modelValue') === 'Original'
      })
    if (!input) {
      throw new Error('Missing summary text input')
    }
    input.vm.$emit('update:modelValue', 'Changed')
    await nextTick()
    expect(propsObject.summary.columns['0'].text).toBe('Original')
    expect(editor.emitted('update:propsObject')).toBeUndefined()
    input.vm.$emit('commit')
    await nextTick()
    expect(editor.emitted('update:propsObject')?.[0][0]).toMatchObject({
      summary: { columns: { '0': { text: 'Changed' } } },
    })
    await editor.setProps({
      propsObject: { columns: [{ title: 'Other', width: 1 }], rows: [] },
    })
    expect(
      editor.findAllComponents(VariableTextField).some((candidate) => {
        return candidate.props('modelValue') === 'Changed'
      }),
    ).toBe(false)
  })

  it('shows columns and merge rules in separate cards and keeps column styles in details', async () => {
    const { wrapper } = mountStructureWorkspace()
    await wrapper
      .get('[data-component="table-structure__column-button"]')
      .trigger('click')
    const sections = wrapper.findAll(
      '[data-part="settings-workspace__section"]',
    )
    expect(
      sections.map((section) =>
        section.get('[data-test-part="form-block__title"]').text(),
      ),
    ).toEqual(expect.arrayContaining(['行与列', '动态合并规则']))
    expect(
      sections[0].find('[data-test-part="table-structure__viewport"]').exists(),
    ).toBe(true)
    expect(sections[0].findComponent(FieldTableMergeRules).exists()).toBe(false)
    expect(
      sections[0].find('[data-test-part="table-column-style"]').exists(),
    ).toBe(false)
    await wrapper.get('[data-part="open-column"]').trigger('click')
    const columnStyles = wrapper
      .get('[data-component="settings-subpage"]')
      .findAll('[data-test-part="table-column-style"]')
      .filter((group) => group.isVisible())
    expect(columnStyles.map((group) => group.get('legend').text())).toEqual([
      '表头样式',
      '表体样式',
    ])
    await wrapper.get('[data-part="subpage-back"]').trigger('click')
    const rules = wrapper.get('[data-settings-section="动态合并规则"]')
    expect(
      rules
        .find('[data-component="form-block"] [data-component="form-block"]')
        .exists(),
    ).toBe(false)
    expect(
      getButton(
        rules.get('[data-test-part="form-block__actions"]'),
        '添加合并规则',
      ).exists(),
    ).toBe(true)
  })

  it('keeps column settings visible while selecting columns, headers and cells', async () => {
    const { editor, node } = mountStructure()
    ctx.store().element.updateProps(node.id, {
      cellOverrides: { '0:0': { bold: true } },
    })
    await nextTick()
    expect(editor.find('.table-structure__object-tabs').exists()).toBe(false)
    expect(editor.text()).not.toContain('更多列设置')
    expect(
      editor.find('[data-component="field-table__advanced"]').exists(),
    ).toBe(true)
    await editor
      .findAll('[data-component="table-structure__column-button"]')[1]
      .trigger('click')
    expect(editor.text()).toContain('第 2 列')
    await editor.get('[data-header-col="0"] [role="textbox"]').trigger('focus')
    expect(
      editor.find('[data-component="field-table__advanced"]').exists(),
    ).toBe(true)
    await editor
      .get('[data-test-part="table-grid-body"] [aria-label="A1"]')
      .trigger('click')
    expect(editor.text()).toContain('第 1 列')
    expect(editor.find('.table-cell-style').exists()).toBe(false)
    expect(node.props.cellOverrides).toEqual({ '0:0': { bold: true } })
  })

  it('shows contextual quick settings for the selected column and edits its binding in place', async () => {
    const { node, wrapper } = mountStructureWorkspace()
    const quick = () => wrapper.get('[data-part="table-column-quick"]')
    const labels = () =>
      quick()
        .findAll('.t-form__label')
        .map((label) => label.text())

    expect(quick().get('[data-part="column-row-number"]').text()).toBe('序号列')
    expect(labels()).toEqual(['列标题', '列宽', '显示方式'])
    expect(quick().text()).not.toContain('最小列宽')
    ctx.store().element.update(node.id, { bindings: { rows: 'rows' } })
    await nextTick()
    expect(labels()).toEqual(['列标题', '绑定字段', '列宽', '显示方式'])
    const field = quick().get('[data-part="column-binding"] input')
    await field.setValue('item.name')
    await field.trigger('blur')
    expect(node.props.columns).toMatchObject([{ bind: 'item.name' }, {}, {}])
    const joinedBinding = quick().get(
      '[data-part="column-binding"] [data-joined]',
    )
    expect(joinedBinding.get('input').element).toBe(field.element)
    expect(joinedBinding.get('button').attributes('aria-haspopup')).toBe(
      'dialog',
    )

    const toggle = quick().getComponent({ name: 'TSwitch' })
    toggle.vm.$emit('update:modelValue', true)
    toggle.vm.$emit('change', true)
    await nextTick()
    expect(labels()).toEqual(['列标题', '列宽'])
    expect(node.props.columns).toMatchObject([
      { bind: 'item.name', rowNumber: true },
      {},
      {},
    ])
  })

  it('collapses existing rules with summaries and only expands one without editing the document', async () => {
    const rulesEditor = mount(FieldTableMergeRules, {
      attachTo: document.body,
      props: {
        propsObject: {
          ...tableElement.createProps(),
          mergeRules: [
            {
              columns: [0, 1],
              fields: ['orderId', 'customer'],
              type: 'fields',
            },
            { columns: [2], fields: [], type: 'fields' },
          ],
        },
      },
    })
    wrappers.push(rulesEditor)
    ctx.store().history.reset()
    const toggles = rulesEditor.findAll(
      '[data-part="section-disclosure__toggle"]',
    )
    const contents = rulesEditor.findAll(
      '[data-part="section-disclosure__content"]',
    )
    expect(toggles[0].text()).toContain('规则 1')
    expect(toggles[0].text()).toContain('第 1 列 · 名称')
    expect(toggles[0].text()).toContain('按分组：orderId、customer')
    expect(toggles[1].text()).toContain('按各列自身值')
    expect(
      contents.every((content) => {
        return !content.isVisible()
      }),
    ).toBe(true)
    expect(toggles[0].attributes('aria-controls')).toBe(
      contents[0].attributes('id'),
    )

    await toggles[0].trigger('click')
    expect(toggles[0].attributes('aria-expanded')).toBe('true')
    expect(contents[0].isVisible()).toBe(true)
    await toggles[1].trigger('click')
    expect(contents[0].isVisible()).toBe(false)
    expect(contents[1].isVisible()).toBe(true)
    await toggles[1].trigger('click')
    expect(contents[1].isVisible()).toBe(false)
    expect(rulesEditor.emitted('update:propsObject')).toBeUndefined()
    expect(ctx.store().history.canUndo).toBe(false)
  })

  it('selects target columns from the table without accepting invalid indices', async () => {
    const { node, wrapper } = mountStructureWorkspace()
    const rulesEditor = wrapper.getComponent(FieldTableMergeRules)
    await nextTick()
    const actions = wrapper
      .get('[data-settings-section="动态合并规则"]')
      .get('[data-test-part="form-block__actions"]')
    await getButton(actions, '添加合并规则').trigger('click')
    const picker = rulesEditor.getComponent({ name: 'TSelect' })
    expect(picker.props('multiple')).toBe(true)
    expect(picker.props('options')).toEqual([
      { label: '第 1 列 · 名称', value: 0 },
      { label: '第 2 列 · 数量', value: 1 },
      { label: '第 3 列 · 备注', value: 2 },
    ])
    picker.vm.$emit('update:modelValue', [0, -1])
    await nextTick()
    expect(node.props.mergeRules).toMatchObject([{ columns: [0] }])
    picker.vm.$emit('update:modelValue', [1, 2])
    await nextTick()
    expect(node.props.mergeRules).toMatchObject([{ columns: [1, 2] }])
  })

  it('opens newly added rules and keeps the correct rule open after deleting an earlier rule', async () => {
    const { node, wrapper } = mountStructureWorkspace()
    const rulesEditor = wrapper.getComponent(FieldTableMergeRules)
    await nextTick()
    const actions = wrapper
      .get('[data-settings-section="动态合并规则"]')
      .get('[data-test-part="form-block__actions"]')
    await getButton(actions, '添加合并规则').trigger('click')
    await getButton(actions, '添加合并规则').trigger('click')
    let rules = rulesEditor.findAll(
      '[data-test-part="field-table__merge-rule"]',
    )
    expect(
      rules[0].get('[data-part="section-disclosure__content"]').isVisible(),
    ).toBe(false)
    expect(
      rules[1].get('[data-part="section-disclosure__content"]').isVisible(),
    ).toBe(true)

    await getButton(rules[1], '按指定分组字段').trigger('click')
    const input = rules[1].get(
      'input[placeholder="字段路径，多个字段用逗号分隔"]',
    )
    await input.setValue('customer')
    await input.trigger('blur')
    expect(
      rules[1].get('[data-part="section-disclosure__summary"]').text(),
    ).toContain('customer')
    expect(
      rules[1].get('[data-part="section-disclosure__content"]').isVisible(),
    ).toBe(true)

    await rules[0]
      .get('[data-component="field-table__merge-remove"]')
      .trigger('click')
    rules = rulesEditor.findAll('[data-test-part="field-table__merge-rule"]')
    expect(rules).toHaveLength(1)
    expect(
      rules[0]
        .get('[data-part="section-disclosure__toggle"]')
        .attributes('aria-expanded'),
    ).toBe('true')
    expect(node.props.mergeRules).toMatchObject([{ fields: ['customer'] }])
    await rules[0]
      .get('[data-component="field-table__merge-remove"]')
      .trigger('click')
    expect(
      rulesEditor.findAll('[data-test-part="field-table__merge-rule"]'),
    ).toHaveLength(0)
    await getButton(actions, '添加合并规则').trigger('click')
    expect(
      rulesEditor.get('[data-part="section-disclosure__content"]').isVisible(),
    ).toBe(true)
  })

  it('edits headers independently of body rows and binding', async () => {
    const node = ctx.store().element.add('table')
    const field = tableElement.inspectorSections
      .flatMap((section) => {
        return section.fields
      })
      .find((entry) => {
        return entry.key === 'columns'
      })
    if (!node || !field) {
      throw new Error('Missing table header field')
    }
    const originalRows = node.props.rows
    const wrapper = mount(InspectorField, { props: { field, node } })
    wrappers.push(wrapper)
    const editor = wrapper.getComponent(FieldTableStructure)
    editor.vm.$emit('update:modelValue', {
      ...editor.props('modelValue'),
      headerMerges: [{ col: 0, colspan: 2, row: 0, rowspan: 1 }],
      headerRows: [
        ['Group', '', 'Notes'],
        ['Name', 'Count', ''],
      ],
    })
    await nextTick()
    expect(node.props.headerRows).toHaveLength(2)
    expect(node.props.headerMerges).toHaveLength(1)
    expect(node.props.rows).toEqual(originalRows)
  })

  it('keeps empty values under basic settings and removes duplicate data controls', () => {
    const sections = tableElement.inspectorSections
    const data = sections.find((section) => section.title === '数据源')
    const empty = sections.find((section) => section.title === '空值处理')
    expect(data).toBeUndefined()
    expect(empty?.tab).toBe('基本设置')
    const borders = sections.find((section) => section.title === '表头边框')
    expect(borders?.fields.map((field) => field.key)).toEqual(['headerBorders'])
    expect(borders?.fields[0].presentation).toBeUndefined()
  })

  it('separates structure from header appearance', () => {
    const sections = tableElement.inspectorSections
    expect(
      sections.filter((section) => {
        return section.tab === '表头样式'
      }),
    ).toHaveLength(4)
    const headerHeight = sections.find((section) => {
      return section.title === '表头高度'
    })
    expect(headerHeight?.tab).toBe('表头样式')
    expect(headerHeight?.fields.map((field) => field.key)).toEqual([
      'headerHeightMode',
      'headerHeightMm',
    ])
    const headerStyle = sections.find((section) => {
      return section.title === '背景与文字' && section.tab === '表头样式'
    })
    expect(headerStyle?.tab).toBe('表头样式')
    expect(
      headerStyle?.fields.every((field) => {
        return (
          field.key !== 'headerHeightMode' && field.key !== 'headerHeightMm'
        )
      }),
    ).toBe(true)
    const headerPagination = sections.find((section) => {
      return section.title === '表头分页'
    })
    expect(headerPagination?.tab).toBe('打印与分页')
    expect(headerPagination?.fields.map((field) => field.key)).toEqual([
      'pagination.repeatHeader',
    ])
    expect(
      sections
        .filter(
          (section) => section.tab !== '表头样式' && section.tab !== '表格结构',
        )
        .flatMap((section) => section.fields)
        .some((field) => {
          return (
            field.key.startsWith('header') ||
            field.key === 'borders.headerBottom'
          )
        }),
    ).toBe(false)
    expect(
      sections
        .flatMap((section) => {
          return section.fields
        })
        .some((field) => {
          return field.key === 'headerRows'
        }),
    ).toBe(false)
  })

  it('edits a single header through column titles without creating custom headers', async () => {
    const node = ctx.store().element.add('table')
    const field = tableElement.inspectorSections
      .flatMap((section) => {
        return section.fields
      })
      .find((entry) => {
        return entry.key === 'columns'
      })
    if (!node || !field) {
      throw new Error('Missing table structure field')
    }
    const wrapper = mount(InspectorField, { props: { field, node } })
    wrappers.push(wrapper)
    await setHeaderValue(wrapper.get('[data-header-col="0"]'), '产品')
    expect(node.props.columns).toMatchObject([{ title: '产品' }, {}, {}])
    expect(node.props.headerRows).toBeUndefined()
    expect(wrapper.find('input[placeholder="列标题"]').exists()).toBe(false)
  })

  it('does not create undo steps when selecting headers without edits', async () => {
    const { editor } = mountStructure()
    ctx.store().history.reset()
    const input = editor.get(
      '[role="textbox"][aria-label="表头第 1 行，第 1 列"]',
    )
    await input.trigger('focus')
    await input.trigger('blur')
    expect(ctx.store().history.canUndo).toBe(false)
  })

  it('opens the data source picker from a header variable button', async () => {
    const { editor } = mountStructure()
    const insertButton = editor
      .get('[data-header-col="0"]')
      .get('[data-test-part="variable-text__insert"]')

    insertButton.element.dispatchEvent(
      new MouseEvent('pointerdown', { bubbles: true, button: 0 }),
    )
    await nextTick()
    await insertButton.trigger('click')
    await nextTick()

    expect(editor.findComponent({ name: 'BindingPicker' }).exists()).toBe(true)
  })

  it('preserves inferred field bindings when a single header is renamed', async () => {
    const { editor, node } = mountStructure()
    ctx.store().dataSource.upsert({
      key: 'items',
      label: 'Items',
      sampleData: [{ 名称: 'Product A' }],
      schema: [],
      type: 'array',
    })
    ctx.store().element.update(node.id, { bindings: { rows: 'items' } })
    await nextTick()
    expect(editor.find('[data-component="table-structure__data"]').text()).toBe(
      'Product A',
    )
    await setHeaderValue(editor.get('[data-header-col="0"]'), '产品')
    expect(node.props.columns).toMatchObject([
      { bind: '名称', title: '产品' },
      {},
      {},
    ])
    expect(editor.find('[data-component="table-structure__data"]').text()).toBe(
      'Product A',
    )
  })

  it('edits single and multiple header rows without a mode switch and supports undo', async () => {
    const { editor, node, wrapper } = mountStructure()
    const originalRows = structuredClone(toRaw(node.props.rows))
    ctx.store().history.reset()
    const gridEditor = editor.get('[data-part="table-structure__editor"]')
    expect(gridEditor.get('.t-radio-group').text()).toContain('相邻')
    expect(gridEditor.get('.t-radio-group').text()).toContain('独立')
    expect(gridEditor.text()).not.toContain('表格网格')
    expect(gridEditor.text()).not.toMatch(/\d+\s*列\s*×\s*\d+\s*数据行/)
    await setHeaderValue(editor.get('[data-header-col="0"]'), '自定义标题')
    await editor.get('[data-header-col="0"] [role="textbox"]').trigger('focus')
    await chooseGridAction(editor, '表头第 1 行操作', 'below')
    expect(node.props.headerRows).toEqual([
      ['自定义标题', '数量', '备注'],
      ['', '', ''],
    ])
    expect(node.props.rows).toEqual(originalRows)
    ctx.store().history.undo()
    await nextTick()
    const restored = ctx.store().selection.primary
    expect(
      restored?.props.headerRows ??
        ctx.store().element.find(node.id)?.node.props.headerRows,
    ).toBeUndefined()
    expect(ctx.store().element.get(node.id)?.props.columns).toMatchObject([
      { title: '自定义标题' },
      {},
      {},
    ])
    expect(wrapper.exists()).toBe(true)
  })

  it('merges a selected range and restores hidden texts when split', async () => {
    const { editor, node } = mountStructure()
    ctx.store().element.updateProps(node.id, { headerRows: [['A', 'B', 'C']] })
    await nextTick()
    const inputs = editor.findAll(
      '[data-component="table-structure__header-input"] [role="textbox"]',
    )
    await inputs[0].trigger('focus')
    await inputs[1].trigger('click', { shiftKey: true })
    await getButton(editor, '合并选区').trigger('click')
    expect(node.props.headerMerges).toEqual([
      { col: 0, colspan: 2, row: 0, rowspan: 1 },
    ])
    expect(
      editor.findAll('[data-component="table-structure__header-input"]'),
    ).toHaveLength(2)
    expect(node.props.headerRows).toEqual([['A', 'B', 'C']])
    await getButton(editor, '拆分单元格').trigger('click')
    expect(node.props.headerMerges).toEqual([])
    expect(
      editor.findAll('[data-component="table-structure__header-input"]'),
    ).toHaveLength(3)
  })

  it('blocks destructive column operations and preserves hidden header settings', async () => {
    const { editor, node } = mountStructure()
    ctx.store().element.updateProps(node.id, {
      headerMerges: [{ col: 0, colspan: 2, row: 0, rowspan: 1 }],
      headerRows: [['Group', '', 'Notes']],
    })
    await nextTick()
    await editor
      .get('[data-component="table-structure__column-button"]')
      .trigger('click')
    await chooseGridAction(editor, '第 1 列操作', 'right')
    expect(node.props.headerRows).toEqual([['Group', '', 'Notes']])
    expect(ctx.store().ui.toasts.at(-1)?.text).toContain('请先拆分')
    await chooseGridAction(editor, '第 1 列操作', 'remove')
    expect(node.props.columns).toHaveLength(3)
    await chooseGridAction(editor, '第 1 列操作', 'insertRight')
    expect(node.props.columns).toHaveLength(3)
    expect(ctx.store().ui.toasts.at(-1)?.text).toContain('请先拆分')
    editor
      .getComponent({ name: 'TSwitch' })
      .vm.$emit('update:modelValue', false)
    await nextTick()
    expect(
      editor.find('[data-component="table-structure__header-input"]').exists(),
    ).toBe(false)
    expect(node.props.headerMerges).toHaveLength(1)
    editor.getComponent({ name: 'TSwitch' }).vm.$emit('update:modelValue', true)
    await nextTick()
    expect(
      editor.findAll('[data-component="table-structure__header-input"]'),
    ).toHaveLength(2)
  })

  it('inserts on either side of the menu column and selects the new column', async () => {
    const { editor, node } = mountStructure()
    ctx.store().element.updateProps(node.id, {
      headerRows: [['A', 'B', 'C']],
      rows: [['a', 'b', 'c']],
    })
    await nextTick()
    await chooseGridAction(editor, '第 2 列操作', 'insertLeft')
    expect(node.props.headerRows).toEqual([['A', '', 'B', 'C']])
    expect(
      editor.get('[data-table-column-button="1"]').attributes('aria-pressed'),
    ).toBe('true')
    await chooseGridAction(editor, '第 3 列操作', 'insertRight')
    expect(node.props.rows).toEqual([['a', '', 'b', '', 'c']])
    expect(
      editor.get('[data-table-column-button="3"]').attributes('aria-pressed'),
    ).toBe('true')
  })

  it('adds and deletes header rows without changing body data', async () => {
    const { editor, node } = mountStructure()
    ctx.store().element.updateProps(node.id, { headerRows: [['A', 'B', 'C']] })
    await nextTick()
    const originalRows = structuredClone(toRaw(node.props.rows))
    await editor.get('[data-header-col="0"] [role="textbox"]').trigger('focus')
    await chooseGridAction(editor, '表头第 1 行操作', 'below')
    expect(node.props.headerRows).toHaveLength(2)
    await chooseGridAction(editor, '表头第 2 行操作', 'remove')
    expect(node.props.headerRows).toEqual([['A', 'B', 'C']])
    expect(node.props.rows).toEqual(originalRows)
  })

  it('replaces the empty grid with actions for the first column and first row', async () => {
    const { editor, node } = mountStructure()
    ctx.store().element.updateProps(node.id, { columns: [], rows: [] })
    await nextTick()
    expect(editor.find('[data-table-edit-grid]').exists()).toBe(false)
    expect(editor.text()).toContain('暂无列')
    await getButton(editor, '添加列').trigger('click')
    expect(editor.text()).toContain('暂无数据行')
    expect(editor.findAll('[data-table-column-button]')).toHaveLength(1)
    await getButton(editor, '添加数据行').trigger('click')
    expect(node.props.rows).toEqual([['']])
    await chooseGridAction(editor, '第 1 列操作', 'remove')
    expect(editor.find('[data-table-edit-grid]').exists()).toBe(false)
    expect(editor.text()).toContain('暂无列')
    ctx.store().element.update(node.id, { bindings: { rows: 'missing' } })
    await nextTick()
    expect(editor.text()).toContain('从数据源配置列')
    await getButton(editor, '添加列').trigger('click')
    expect(editor.text()).toContain('暂无示例数据')
    expect(editor.text()).not.toContain('添加数据行')
  })

  it('selects unbound fields across searches and undoes the whole batch together', async () => {
    const { editor, node } = mountStructure()
    expect(getButton(editor, '数据源').attributes('disabled')).toBeDefined()
    const store = ctx.store()
    store.dataSource.upsert({
      key: 'orders',
      label: '订单',
      schema: [
        { name: 'id', type: 'string' },
        {
          children: [{ label: '品名', name: 'name', type: 'string' }],
          name: 'product',
          type: 'object',
        },
        {
          children: [
            { name: 'value', type: 'number' },
            { name: 'currency', type: 'string' },
          ],
          name: 'prices',
          type: 'array',
        },
      ],
      type: 'array',
    })
    store.element.update(node.id, { bindings: { rows: 'orders' } })
    store.element.updateProps(node.id, {
      columns: [
        { title: 'ID', width: 1 },
        { bind: 'prices.0.currency', title: '币种', width: 1 },
      ],
    })
    await nextTick()
    store.history.reset()
    await getButton(editor, '数据源').trigger('click')
    const picker = editor.getComponent({ name: 'TableColumnPicker' })
    picker
      .getComponent({ name: 'TRadioGroup' })
      .vm.$emit('update:modelValue', 'append')
    await nextTick()
    const search = picker.getComponent({ name: 'TInput' })
    const checkboxes = picker.findAllComponents({ name: 'TCheckbox' })
    expect(checkboxes.filter((box) => box.props('disabled'))).toHaveLength(2)
    for (const query of ['prices[0].value', '品名']) {
      search.vm.$emit('update:modelValue', query)
      await nextTick()
      expect(picker.findAllComponents({ name: 'TCheckbox' })).toHaveLength(2)
      picker.getComponent({ name: 'TCheckbox' }).vm.$emit('change', true)
    }
    picker.getComponent({ name: 'BaseDialog' }).vm.$emit('confirm')
    await nextTick()
    expect(node.props.columns).toMatchObject([
      { title: 'ID' },
      { bind: 'prices.0.currency' },
      { bind: 'product.name', title: '品名', width: 20 },
      { bind: 'prices[0].value', title: 'value', width: 20 },
    ])
    store.history.undo()
    expect(store.element.find(node.id)?.node.props.columns).toHaveLength(2)
  })

  it('adds a shared column and preserves static cell overrides when deleting a data row', async () => {
    const { editor, node } = mountStructure()
    ctx.store().element.updateProps(node.id, {
      cellOverrides: { '0:0': { bold: true }, '1:1': { color: '#123456' } },
      headerRows: [['A', 'B', 'C']],
      rows: [
        ['a', 'b', 'c'],
        ['d', 'e', 'f'],
      ],
    })
    await nextTick()
    await getButton(editor, '添加列').trigger('click')
    expect(node.props.headerRows).toEqual([['A', 'B', 'C', '']])
    expect(node.props.rows).toEqual([
      ['a', 'b', 'c', ''],
      ['d', 'e', 'f', ''],
    ])
    await editor
      .get('[data-test-part="table-grid-body"] [aria-label="A2"]')
      .trigger('click')
    await chooseGridAction(editor, '第 1 数据行操作', 'remove')
    expect(node.props.headerRows).toEqual([['A', 'B', 'C', '']])
    expect(node.props.rows).toEqual([['d', 'e', 'f', '']])
    expect(node.props.cellOverrides).toEqual({ '0:1': { color: '#123456' } })
  })

  it('allows typing comma-separated merge fields without dropping the delimiter', async () => {
    const propsObject = {
      ...tableElement.createProps(),
      mergeRules: [{ columns: [0], fields: ['group'], type: 'fields' }],
    }
    const wrapper = mount(FieldTable, {
      props: { propsObject, tableMode: 'columns' },
    })
    wrappers.push(wrapper)
    const input = wrapper.get(
      'input[placeholder="字段路径，多个字段用逗号分隔"]',
    )
    await input.setValue('group,')
    expect((input.element as HTMLInputElement).value).toBe('group,')
    await input.setValue('group,category')
    await input.trigger('blur')
    const updates = wrapper.emitted('update:propsObject') ?? []
    expect(updates[updates.length - 1][0]).toMatchObject({
      mergeRules: [{ fields: ['group', 'category'] }],
    })
  })

  it('only exposes group editing when an explicit grouping mode is selected', async () => {
    const editor = mount(FieldTable, {
      props: {
        embedded: true,
        propsObject: {
          ...tableElement.createProps(),
          mergeRules: [{ columns: [0], fields: [], type: 'fields' }],
        },
        showMergeRules: true,
        tableMode: 'columns',
      },
    })
    wrappers.push(editor)

    const rule = editor.get('[data-test-part="field-table__merge-rule"]')
    expect(rule.text()).toContain('要合并的列')
    expect(rule.text()).toContain('各列分别判断是否合并')
    expect(
      rule.find('input[placeholder="字段路径，多个字段用逗号分隔"]').exists(),
    ).toBe(false)
    await getButton(rule, '按指定分组字段').trigger('click')
    expect(rule.text()).toContain('所有分组字段值均相同且非空时合并')
    expect(
      rule.find('input[placeholder="字段路径，多个字段用逗号分隔"]').exists(),
    ).toBe(true)
    expect(editor.emitted('commit')).toBeUndefined()
    expect(rule.findComponent({ name: 'TSelect' }).exists()).toBe(true)
    expect(rule.text()).not.toContain('自定义函数')
    expect(rule.text()).not.toContain('已注册函数名')
  })

  it('only adds configuration rules and separates removal from stacked fields', async () => {
    const editor = mount(FieldTable, {
      props: {
        embedded: true,
        'onUpdate:propsObject': function (value) {
          void editor.setProps({ propsObject: value })
        },
        propsObject: tableElement.createProps(),
        showMergeRules: true,
        tableMode: 'columns',
      },
    })
    wrappers.push(editor)
    await getButton(editor, '添加合并规则').trigger('click')
    const rule = editor.get('[data-test-part="field-table__merge-rule"]')
    const toolbar = rule.get('[data-part="section-disclosure__header"]')
    expect(toolbar.text()).toContain('规则 1')
    expect(toolbar.findComponent({ name: 'TSelect' }).exists()).toBe(false)
    expect(
      toolbar.get('button[aria-label="删除合并规则"]').classes(),
    ).toContain('t-button--icon-only')
    expect(
      rule
        .get('[data-component="field-table__merge-fields"]')
        .findAll('[data-component="designer-field"]'),
    ).toHaveLength(2)
    expect(
      rule.findAll('.t-form__label').every((label) => {
        return label.classes().includes('t-form__label--top')
      }),
    ).toBe(true)

    expect(
      rule.find('input[placeholder="字段路径，多个字段用逗号分隔"]').exists(),
    ).toBe(false)
    expect(editor.props('propsObject').mergeRules).toMatchObject([
      { columns: [0], type: 'fields' },
    ])

    await getButton(editor, '添加合并规则').trigger('click')
    expect(
      editor.findAll('[data-test-part="field-table__merge-rule"]'),
    ).toHaveLength(2)
    await editor
      .get('[data-component="field-table__merge-remove"]')
      .trigger('click')
    expect(
      editor.findAll('[data-test-part="field-table__merge-rule"]'),
    ).toHaveLength(1)
    expect(editor.props('propsObject').mergeRules).toMatchObject([
      { columns: [1], type: 'fields' },
    ])
  })

  it('remaps header cells and dynamic target columns after deleting a column', async () => {
    const propsObject = {
      ...tableElement.createProps(),
      headerMerges: [{ col: 1, colspan: 2, row: 0, rowspan: 1 }],
      headerRows: [['A', 'B', 'C']],
      mergeRules: [{ columns: [2], fields: ['group'], type: 'fields' }],
    }
    const wrapper = mount(FieldTable, {
      props: { propsObject, tableMode: 'columns' },
    })
    wrappers.push(wrapper)
    await wrapper.get('button[title="删除列"]').trigger('click')
    const updates = wrapper.emitted('update:propsObject') ?? []
    expect(updates[updates.length - 1][0]).toMatchObject({
      headerMerges: [{ col: 0, colspan: 2, row: 0, rowspan: 1 }],
      headerRows: [['B', 'C']],
      mergeRules: [{ columns: [1] }],
    })
  })

  it('appends selected relative merge fields without duplicates or changing other rules', async () => {
    const editor = mount(FieldTable, {
      global: { stubs: { BindingPicker: true } },
      props: {
        bindings: { rows: 'data.items' },
        embedded: true,
        'onUpdate:propsObject': function (value) {
          void editor.setProps({ propsObject: value })
        },
        propsObject: {
          ...tableElement.createProps(),
          mergeRules: [
            { columns: [0], fields: ['group'], type: 'fields' },
            { columns: [1], fields: ['category'], type: 'fields' },
          ],
        },
        showMergeRules: true,
        tableMode: 'columns',
      },
    })
    wrappers.push(editor)
    const rules = editor.findAll('[data-test-part="field-table__merge-rule"]')
    const button = rules[1].get('button[aria-label="从数据源选取字段"]')
    await button.trigger('click')
    const picker = editor.getComponent({ name: 'binding-picker' })
    expect(picker.props()).toMatchObject({
      mode: 'field',
      relativeTo: 'data.items',
      sources: ctx.store().dataSource.list,
      title: '分组字段',
    })
    picker.vm.$emit('close')
    await nextTick()
    expect(editor.emitted('commit')).toBeUndefined()

    for (const path of ['group.id', 'group.id', 'region']) {
      await button.trigger('click')
      editor.getComponent({ name: 'binding-picker' }).vm.$emit('apply', path)
      await nextTick()
      expect(editor.findComponent({ name: 'binding-picker' }).exists()).toBe(
        false,
      )
    }
    expect(editor.props('propsObject').mergeRules).toMatchObject([
      { columns: [0], fields: ['group'] },
      { columns: [1], fields: ['category', 'group.id', 'region'] },
    ])
    expect(rules[1].get('[data-part="merge-field-tags"]').text()).toContain(
      'group.id',
    )
    expect(rules[1].get('[data-part="merge-field-tags"]').text()).toContain(
      'region',
    )
  })

  it('disables merge field selection until table rows are bound', async () => {
    const editor = mount(FieldTable, {
      props: {
        propsObject: {
          ...tableElement.createProps(),
          mergeRules: [{ columns: [0], fields: [], type: 'fields' }],
        },
        tableMode: 'columns',
      },
    })
    wrappers.push(editor)
    const rule = editor.get('[data-test-part="field-table__merge-rule"]')
    await getButton(rule, '按指定分组字段').trigger('click')
    const button = rule.get('button[aria-label="从数据源选取字段"]')
    expect(button.attributes('disabled')).toBeDefined()
    expect(button.attributes('title')).toBeUndefined()
    const tooltip = editor.getComponent(PopupLayerTooltip)
    expect(tooltip.props('content')).toContain('绑定行数据源')
    expect(tooltip.props('delay')).toBe(0)
    expect(
      editor.find('input[placeholder="字段路径，多个字段用逗号分隔"]').exists(),
    ).toBe(true)
  })
})
