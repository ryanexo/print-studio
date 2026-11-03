/**
 * 表格元素：列定义（标题 / 宽度权重 / 对齐）+ 行数据。
 * 行高按元素高度平均分配，样式由 buildTableStyles 统一计算。
 */

import { defineElement } from '@/core/element-registry'
import { FONT_FAMILIES } from '@/core/render/text-layout'
import type { InspectorSection } from '@/core/types'
import TablePreview from '../previews/table-preview.vue'
import { buildTableStyles, type TableColumn, type TableProps } from '../shared/table-style'

const inspectorSections: InspectorSection[] = [
  {
    title: '表格',
    fields: [
      { key: 'columns', label: '列定义', type: 'table', tableMode: 'columns' },
      { key: 'rows', label: '行数据', type: 'table', tableMode: 'rows', bindable: true, help: '绑定数组后行数据由打印输入生成，列通过"绑定字段"取值' },
    ],
  },
  {
    title: '表头',
    fields: [
      { key: 'headerVisible', label: '显示表头', type: 'boolean' },
      { key: 'headerBackground', label: '表头背景', type: 'color', showIf: props => props.headerVisible !== false },
      { key: 'headerColor', label: '表头文字色', type: 'color', showIf: props => props.headerVisible !== false },
    ],
  },
  {
    title: '样式',
    fields: [
      { key: 'fontFamily', label: '字体', type: 'select', options: FONT_FAMILIES },
      { key: 'fontSize', label: '字号', type: 'number', min: 4, max: 60, step: 0.5, unit: 'pt' },
      { key: 'color', label: '文字颜色', type: 'color' },
      { key: 'borderColor', label: '边框颜色', type: 'color' },
      { key: 'borderWidth', label: '边框宽度', type: 'number', min: 0.1, max: 3, step: 0.05, unit: 'mm' },
      { key: 'padding', label: '单元格内边距', type: 'number', min: 0, max: 10, step: 0.5, unit: 'mm' },
      { key: 'stripe', label: '隔行变色', type: 'boolean' },
      { key: 'stripeColor', label: '斑马纹颜色', type: 'color', showIf: props => props.stripe === true },
    ],
  },
]

export const tableElement = defineElement({
  type: 'table',
  label: '表格',
  icon: 'table',
  order: 80,
  shortcut: 'g',
  defaultSize: { width: 120, height: 40 },
  createProps: () => ({
    columns: [
      { title: '名称', width: 2, align: 'left' },
      { title: '数量', width: 1, align: 'center' },
      { title: '备注', width: 1.5, align: 'left' },
    ] satisfies TableColumn[],
    rows: [
      ['示例数据 1', '2', ''],
      ['示例数据 2', '1', ''],
    ],
    headerVisible: true,
    headerBackground: '#f0f0f0',
    headerColor: '#111111',
    color: '#222222',
    borderColor: '#999999',
    borderWidth: 0.2,
    fontSize: 9,
    fontFamily: 'Microsoft YaHei',
    stripe: false,
    stripeColor: '#f7f7f7',
    padding: 1.5,
  }),
  inspectorSections,
  previewComponent: TablePreview,
  toHtml(ctx) {
    const props = ctx.props as unknown as TableProps
    const styles = buildTableStyles(props)
    const columns = Array.isArray(props.columns) ? props.columns : []
    const rows = Array.isArray(props.rows) ? props.rows : []
    const totalWeight = columns.reduce((sum, column) => sum + (column.width > 0 ? column.width : 1), 0) || 1
    const styleToString = (style: Record<string, string>) => Object.entries(style)
      .map(([key, value]) => `${key.replace(/[A-Z]/g, ch => `-${ch.toLowerCase()}`)}: ${value}`)
      .join('; ')
    const escape = (value: unknown) => String(value ?? '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')

    const colgroup = `<colgroup>${columns
      .map(column => `<col style="width:${(((column.width > 0 ? column.width : 1) / totalWeight) * 100).toFixed(3)}%" />`)
      .join('')}</colgroup>`

    const bodyRowPercent = rows.length > 0 ? 100 / (rows.length + (props.headerVisible ? 1 : 0)) : 100
    const headerRow = props.headerVisible === false
      ? ''
      : `<thead><tr style="height:${(100 / (rows.length + 1)).toFixed(3)}%">${columns
          .map(column => `<th style="${styleToString({ ...styles.headerCellStyle, textAlign: column.align })}">${escape(column.title)}</th>`)
          .join('')}</tr></thead>`

    const bodyRows = rows
      .map((row, rowIndex) => {
        const cells = columns
          .map((column, colIndex) => {
            const value = row[colIndex]
            return `<td style="${styleToString(styles.bodyCellStyle(column, rowIndex))}">${escape(value)}</td>`
          })
          .join('')
        return `<tr style="height:${bodyRowPercent.toFixed(3)}%">${cells}</tr>`
      })
      .join('')

    return `<table style="${styleToString(styles.tableStyle)}">${colgroup}${headerRow}<tbody>${bodyRows}</tbody></table>`
  },
  toPdf(ctx) {
    const props = ctx.props as unknown as TableProps
    const columns = Array.isArray(props.columns) ? props.columns : []
    const rows = Array.isArray(props.rows) ? props.rows : []
    const totalWeight = columns.reduce((sum, column) => sum + (column.width > 0 ? column.width : 1), 0) || 1
    const draw = ctx.draw
    const pdf = ctx.pdf

    // 列边界
    const columnXs: number[] = [ctx.node.x]
    let accX = ctx.node.x
    for (const column of columns) {
      accX += (ctx.node.width * (column.width > 0 ? column.width : 1)) / totalWeight
      columnXs.push(accX)
    }
    const rowCount = rows.length + (props.headerVisible ? 1 : 0)
    const rowHeight = ctx.node.height / Math.max(1, rowCount)

    // 背景：表头 + 斑马纹
    let rowY = ctx.node.y
    for (let rowIndex = 0; rowIndex < rowCount; rowIndex++) {
      const isHeader = props.headerVisible && rowIndex === 0
      const isStripe = props.stripe && !isHeader && (props.headerVisible ? rowIndex - 1 : rowIndex) % 2 === 1
      const background = isHeader ? props.headerBackground : (isStripe ? props.stripeColor : 'transparent')
      if (background && background !== 'transparent') {
        draw.rect(ctx.node.x, rowY, ctx.node.width, rowHeight, { fill: background })
      }
      rowY += rowHeight
    }

    // 网格线
    if (props.borderWidth > 0 && props.borderColor && props.borderColor !== 'transparent') {
      for (let rowIndex = 0; rowIndex <= rowCount; rowIndex++) {
        const y = ctx.node.y + rowIndex * rowHeight
        draw.line(ctx.node.x, y, ctx.node.x + ctx.node.width, y, { color: props.borderColor, widthMm: props.borderWidth })
      }
      for (let colIndex = 0; colIndex <= columns.length; colIndex++) {
        const x = columnXs[colIndex]
        draw.line(x, ctx.node.y, x, ctx.node.y + ctx.node.height, { color: props.borderColor, widthMm: props.borderWidth })
      }
    }

    // 单元格文字
    pdf.setFontSize(props.fontSize)
    const padding = props.padding ?? 1.5
    for (let rowIndex = 0; rowIndex < rowCount; rowIndex++) {
      const isHeader = props.headerVisible && rowIndex === 0
      const sourceRow = isHeader ? null : rows[props.headerVisible ? rowIndex - 1 : rowIndex]
      for (let colIndex = 0; colIndex < columns.length; colIndex++) {
        const column = columns[colIndex]
        const value = isHeader ? column.title : (sourceRow ? sourceRow[colIndex] : '')
        if (value == null || value === '') {
          continue
        }
        draw.text({
          text: String(value),
          x: columnXs[colIndex],
          y: ctx.node.y + rowIndex * rowHeight,
          width: columnXs[colIndex + 1] - columnXs[colIndex],
          height: rowHeight,
          fontFamily: props.fontFamily,
          fontSizePt: props.fontSize,
          fontWeight: isHeader ? '700' : '400',
          color: isHeader ? props.headerColor : props.color,
          lineHeight: 1.25,
          letterSpacingPt: 0,
          align: column.align,
          verticalAlign: 'middle',
          paddingMm: padding,
        })
      }
    }
  },
})
