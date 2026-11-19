import type { VueWrapper } from '@vue/test-utils'

import { mount } from '@vue/test-utils'
import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { nextTick, toRaw } from 'vue'

// @vitest-environment jsdom
import { registerBuiltinElements } from '@/elements'
import { tableElement } from '@/elements/definitions/table-element'

import FieldTableDataSource from '../components/fields/field-table-data-source.vue'
import FieldTableHeaderStyle from '../components/fields/field-table-header-style.vue'
import FieldTableMergeRules from '../components/fields/field-table-merge-rules.vue'
import FieldTableStructure from '../components/fields/field-table-structure.vue'
import FieldTable from '../components/fields/field-table.vue'
import TableInspectorControl from '../components/forms/table-inspector-control.vue'
import InspectorField from '../components/panels/inspector-field.vue'
import FormBlock from '../components/ui/form-block.vue'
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
    global: { stubs: { BaseDialog: true } },
    props: { field, node },
  })
  wrappers.push(wrapper)
  return { editor: wrapper.getComponent(FieldTableStructure), node, wrapper }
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
        tableMode: 'rows',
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
    picker.vm.$emit('apply', 'orders')
    await nextTick()
    await editor.setProps({ bindings: node.bindings, modelValue: node.props })
    expect(node.bindings).toEqual({ name: 'title', rows: 'orders' })
    expect(node.props.rows).toEqual([])
    expect(editor.find('.table-rows').exists()).toBe(false)
    expect(sourceEditor.text()).toContain('订单')
    expect(sourceEditor.text()).toContain('orders')
    expect(editor.text()).not.toContain('行数据绑定：')
    radio.vm.$emit('change', 'static')
    await nextTick()
    expect(node.bindings).toEqual({ name: 'title' })
    ctx.store().history.undo()
    expect(ctx.store().element.get(node.id)?.bindings?.rows).toBe('orders')
    ctx.store().history.undo()
    expect(ctx.store().element.get(node.id)?.props.rows).toEqual(originalRows)
  })

  it('starts independent header styles from inherited values and resets to inheritance', async () => {
    const { editor, node } = mountStructure()
    ctx.store().element.updateProps(node.id, {
      headerBold: false,
      headerFontSize: 16,
      headerPaddingMm: 0,
      headerWrap: false,
    })
    await nextTick()
    const styleEditor = editor.getComponent(FieldTableHeaderStyle)
    const toggle = styleEditor.getComponent({ name: 'TSwitch' })
    expect(styleEditor.find('.table-header-style__grid').exists()).toBe(false)
    toggle.vm.$emit('update:modelValue', false)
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
      styleEditor.findAll('.table-header-style__grid > .designer-field'),
    ).toHaveLength(9)
    const size = styleEditor.findAllComponents({ name: 'TInputNumber' })[0]
    size.vm.$emit('update:modelValue', 20)
    await nextTick()
    expect(
      (node.props.columns as { headerStyle?: unknown }[])[0].headerStyle,
    ).toMatchObject({ fontSize: 20 })
    toggle.vm.$emit('update:modelValue', true)
    await nextTick()
    expect(
      (node.props.columns as { headerStyle?: unknown }[])[0].headerStyle,
    ).toBeUndefined()
    expect(styleEditor.find('.table-header-style__grid').exists()).toBe(false)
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
      'summary.style.align',
      'summary.style.vAlign',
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

  it('groups each summary column with stacked fields and conditional text input', async () => {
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
    const columns = editor.findAll('.field-table__summary-column')
    expect(columns).toHaveLength(3)
    expect(columns[0].get('.field-table__summary-title').text()).toBe('名称')
    expect(columns[0].get('.field-table__summary-fields').text()).toContain(
      '汇总方式',
    )
    expect(
      columns[0].findAll('.field-table__summary-fields > .designer-field'),
    ).toHaveLength(2)
    expect(
      columns[1].findAll('.field-table__summary-fields > .designer-field'),
    ).toHaveLength(1)
    expect(
      editor.findAll('.t-form__label').every((label) => {
        return label.classes().includes('t-form__label--top')
      }),
    ).toBe(true)

    columns[0]
      .getComponent({ name: 'TSelect' })
      .vm.$emit('update:modelValue', 'sum')
    await nextTick()
    expect(
      columns[0].findAll('.field-table__summary-fields > .designer-field'),
    ).toHaveLength(1)
    expect(editor.emitted('update:propsObject')?.[0][0]).toMatchObject({
      summary: { columns: { '0': { type: 'sum' } } },
    })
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
      props: { expanded: true, propsObject, tableMode: 'columns' },
    })
    wrappers.push(editor)
    const input = editor.get('input[placeholder="小数位"]')
    await input.setValue('4')
    expect(propsObject.columns[0].format.digits).toBe(2)
    expect(editor.emitted('update:propsObject')).toBeUndefined()
    await input.trigger('blur')
    expect(editor.emitted('update:propsObject')?.[0][0]).toMatchObject({
      columns: [{ format: { digits: 4 } }],
    })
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

  it('separates header editing, column settings and merge rules into titled sections', () => {
    const { editor } = mountStructure()
    const sections = editor.findAllComponents(FormBlock)
    expect(
      sections.map((section) => {
        return section.props('title')
      }),
    ).toEqual(['表头结构', '列设置', '动态合并规则'])
    expect(sections[0].find('.table-structure__viewport').exists()).toBe(true)
    expect(sections[1].findComponent(FieldTable).exists()).toBe(true)
    expect(sections[1].find('.field-table__merge-rule').exists()).toBe(false)
    expect(sections[2].get('.form-block__actions').text()).toContain(
      '添加合并规则',
    )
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
    const toggles = rulesEditor.findAll('.field-table__merge-toggle')
    const contents = rulesEditor.findAll('.field-table__merge-content')
    expect(toggles[0].text()).toContain('规则 1')
    expect(toggles[0].text()).toContain('第 1, 2 列 · orderId, customer')
    expect(toggles[1].text()).toContain('第 3 列 · 按各列相同值')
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

  it('opens newly added rules and keeps the correct rule open after deleting an earlier rule', async () => {
    const { editor, node } = mountStructure()
    const rulesEditor = editor.getComponent(FieldTableMergeRules)
    await getButton(rulesEditor, '添加合并规则').trigger('click')
    await getButton(rulesEditor, '添加合并规则').trigger('click')
    let rules = rulesEditor.findAll('.field-table__merge-rule')
    expect(rules[0].get('.field-table__merge-content').isVisible()).toBe(false)
    expect(rules[1].get('.field-table__merge-content').isVisible()).toBe(true)

    const input = rules[1].get(
      'input[placeholder="字段路径，多个字段用逗号分隔"]',
    )
    await input.setValue('customer')
    await input.trigger('blur')
    expect(rules[1].get('.field-table__merge-summary').text()).toContain(
      'customer',
    )
    expect(rules[1].get('.field-table__merge-content').isVisible()).toBe(true)

    await rules[0].get('.field-table__merge-remove').trigger('click')
    rules = rulesEditor.findAll('.field-table__merge-rule')
    expect(rules).toHaveLength(1)
    expect(
      rules[0].get('.field-table__merge-toggle').attributes('aria-expanded'),
    ).toBe('true')
    expect(node.props.mergeRules).toMatchObject([{ fields: ['customer'] }])
    await rules[0].get('.field-table__merge-remove').trigger('click')
    expect(rulesEditor.findAll('.field-table__merge-rule')).toHaveLength(0)
    await getButton(rulesEditor, '添加合并规则').trigger('click')
    expect(rulesEditor.get('.field-table__merge-content').isVisible()).toBe(
      true,
    )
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

  it('separates structure from header appearance', () => {
    const sections = tableElement.inspectorSections
    expect(
      sections.filter((section) => {
        return section.tab === '表头样式'
      }),
    ).toHaveLength(5)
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
    expect(headerPagination?.tab).toBe('表头样式')
    expect(headerPagination?.fields.map((field) => field.key)).toEqual([
      'pagination.repeatHeader',
    ])
    expect(
      sections
        .filter(
          (section) => section.tab !== '表头样式' && section.tab !== '结构与列',
        )
        .flatMap((section) => section.fields)
        .some((field) => {
          return (
            field.key.startsWith('header') ||
            field.key === 'borders.headerBottom' ||
            field.key === 'pagination.repeatHeader'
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
      .get('.variable-text__insert')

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
    expect(editor.find('.table-structure__data').text()).toBe('Product A')
    await setHeaderValue(editor.get('[data-header-col="0"]'), '产品')
    expect(node.props.columns).toMatchObject([
      { bind: '名称', title: '产品' },
      {},
      {},
    ])
    expect(editor.find('.table-structure__data').text()).toBe('Product A')
  })

  it('edits single and multiple header rows without a mode switch and supports undo', async () => {
    const { editor, node, wrapper } = mountStructure()
    const originalRows = structuredClone(toRaw(node.props.rows))
    ctx.store().history.reset()
    expect(editor.findAllComponents({ name: 'TRadioGroup' })).toHaveLength(0)
    await setHeaderValue(editor.get('[data-header-col="0"]'), '自定义标题')
    await getButton(editor, '添加表头行').trigger('click')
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
      '.table-structure__header-input [role="textbox"]',
    )
    await inputs[0].trigger('focus')
    await inputs[1].trigger('click', { shiftKey: true })
    await getButton(editor, '合并选区').trigger('click')
    expect(node.props.headerMerges).toEqual([
      { col: 0, colspan: 2, row: 0, rowspan: 1 },
    ])
    expect(editor.findAll('.table-structure__header-input')).toHaveLength(2)
    expect(node.props.headerRows).toEqual([['A', 'B', 'C']])
    await getButton(editor, '拆分单元格').trigger('click')
    expect(node.props.headerMerges).toEqual([])
    expect(editor.findAll('.table-structure__header-input')).toHaveLength(3)
  })

  it('blocks destructive column operations and preserves hidden header settings', async () => {
    const { editor, node } = mountStructure()
    ctx.store().element.updateProps(node.id, {
      headerMerges: [{ col: 0, colspan: 2, row: 0, rowspan: 1 }],
      headerRows: [['Group', '', 'Notes']],
    })
    await nextTick()
    await editor.get('button[title="向右移动列"]').trigger('click')
    expect(node.props.headerRows).toEqual([['Group', '', 'Notes']])
    expect(ctx.store().ui.toasts.at(-1)?.text).toContain('请先拆分')
    await editor.get('button[title="删除列"]').trigger('click')
    expect(node.props.columns).toHaveLength(3)
    editor
      .getComponent({ name: 'TSwitch' })
      .vm.$emit('update:modelValue', false)
    await nextTick()
    expect(editor.find('.table-structure__header-input').exists()).toBe(false)
    expect(node.props.headerMerges).toHaveLength(1)
    editor.getComponent({ name: 'TSwitch' }).vm.$emit('update:modelValue', true)
    await nextTick()
    expect(editor.findAll('.table-structure__header-input')).toHaveLength(2)
  })

  it('adds and deletes header rows without changing body data', async () => {
    const { editor, node } = mountStructure()
    ctx.store().element.updateProps(node.id, { headerRows: [['A', 'B', 'C']] })
    await nextTick()
    const originalRows = structuredClone(toRaw(node.props.rows))
    await getButton(editor, '添加表头行').trigger('click')
    expect(node.props.headerRows).toHaveLength(2)
    await editor
      .get('[role="textbox"][aria-label="表头第 2 行，第 1 列"]')
      .trigger('focus')
    await getButton(editor, '删除表头行').trigger('click')
    expect(node.props.headerRows).toEqual([['A', 'B', 'C']])
    expect(node.props.rows).toEqual(originalRows)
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

  it('explains merge columns, grouping and data-loss warnings', () => {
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

    expect(editor.text()).toContain('仅纵向合并相邻数据行，不影响表头')
    const rule = editor.get('.field-table__merge-rule')
    const fields = rule.findAll('.designer-field')
    expect(fields[0].text()).toContain('要合并的列')
    expect(fields[0].text()).toContain(
      '输入 1,2，表示分别对第 1 列和第 2 列执行纵向合并',
    )
    expect(fields[1].text()).toContain('所有分组字段值均相同且非空时合并')
    expect(fields[1].text()).toContain(
      '未设置分组字段时，各列按自身相同且非空的值分别合并',
    )
    expect(rule.text()).toContain('相邻行的所有分组字段值均相同且非空时')
    expect(rule.text()).toContain(
      '合并后仅显示首行的值，不保留其他行的不同内容，也不计算合计值',
    )
    expect(rule.findAll('.hint-text')).toHaveLength(1)
    expect(editor.emitted('commit')).toBeUndefined()

    expect(rule.findComponent({ name: 'TSelect' }).exists()).toBe(false)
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
    const rule = editor.get('.field-table__merge-rule')
    const toolbar = rule.get('.field-table__merge-toolbar')
    expect(toolbar.text()).toContain('规则 1')
    expect(toolbar.findComponent({ name: 'TSelect' }).exists()).toBe(false)
    expect(
      toolbar.get('button[aria-label="删除合并规则"]').classes(),
    ).toContain('t-button--icon-only')
    expect(
      rule.get('.field-table__merge-fields').findAll('.designer-field'),
    ).toHaveLength(2)
    expect(
      rule.findAll('.t-form__label').every((label) => {
        return label.classes().includes('t-form__label--top')
      }),
    ).toBe(true)

    expect(
      rule.find('input[placeholder="字段路径，多个字段用逗号分隔"]').exists(),
    ).toBe(true)
    expect(editor.props('propsObject').mergeRules).toMatchObject([
      { columns: [0], type: 'fields' },
    ])

    await getButton(editor, '添加合并规则').trigger('click')
    expect(editor.findAll('.field-table__merge-rule')).toHaveLength(2)
    await editor.get('.field-table__merge-remove').trigger('click')
    expect(editor.findAll('.field-table__merge-rule')).toHaveLength(1)
    expect(editor.props('propsObject').mergeRules).toMatchObject([
      { columns: [0], type: 'fields' },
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
    const rules = editor.findAll('.field-table__merge-rule')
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
    expect(
      (
        rules[1].get('input[placeholder="字段路径，多个字段用逗号分隔"]')
          .element as HTMLInputElement
      ).value,
    ).toBe('category,group.id,region')
  })

  it('disables merge field selection until table rows are bound', () => {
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
    const button = editor.get(
      '.field-table__merge-rule button[aria-label="从数据源选取字段"]',
    )
    expect(button.attributes('disabled')).toBeDefined()
    expect(button.attributes('title')).toContain('绑定行数据源')
    expect(
      editor.find('input[placeholder="字段路径，多个字段用逗号分隔"]').exists(),
    ).toBe(true)
  })
})
