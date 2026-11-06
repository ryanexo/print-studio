import type { InspectorSection, InspectorValueAccessor } from '@/core/types'
/**
 * 表格元素：列定义（标题 / 宽度权重 / 对齐）+ 行数据。
 * 行高按元素高度平均分配，样式由 buildTableStyles 统一计算。
 */

import {
  createChildContext,
  guessColumnBind,
  isPlainObject,
  resolvePath,
} from '@/core/data-context'
import { defineElement } from '@/core/element-registry'
import { propertyBinding } from '@/core/inspector'
import { styleToString } from '@/core/render/html'
import { FONT_FAMILIES } from '@/core/render/text-layout'
import { ptToMm } from '@/core/units'
import { trans } from '@/locales/runtime'

import type { TableColumn, TableProps } from '../shared/table-style'

import { buildTableStyles, TABLE_LINE_HEIGHT } from '../shared/table-style'

const tableValue: InspectorValueAccessor = {
  get(node) {
    return node.props
  },
  set(node, value) {
    if (!isPlainObject(value)) {
      throw new Error('Table properties must be an object')
    }
    return { props: { ...node.props, ...value } }
  },
}

const inspectorSections: InspectorSection[] = [
  {
    fields: [
      {
        controlProps: { tableMode: 'columns' },
        key: 'columns',
        get label() {
          return trans('elements.tableElement.columnsLabel')
        },
        stacked: true,
        type: 'table',
        value: tableValue,
      },
      {
        binding: {
          ...propertyBinding('collection'),
          formatHint(path) {
            return trans('designer.inspectorField.rowBindingHint', {
              bindingPath: path,
            })
          },
        },
        controlProps: { tableMode: 'rows' },
        get help() {
          return trans('elements.tableElement.columnsBindingHint')
        },
        key: 'rows',
        get label() {
          return trans('elements.tableElement.rowsLabel')
        },
        stacked: true,
        type: 'table',
        value: tableValue,
      },
    ],
    get tab() {
      return trans('elements.tableElement.dataTab')
    },
    get title() {
      return trans('elements.tableElement.tableSection')
    },
  },
  {
    fields: [
      {
        key: 'headerVisible',
        get label() {
          return trans('elements.tableElement.showHeaderLabel')
        },
        type: 'boolean',
      },
      {
        key: 'headerBackground',
        get label() {
          return trans('elements.tableElement.headerBackgroundLabel')
        },
        showIf: (props) => props.headerVisible !== false,
        type: 'color',
      },
      {
        key: 'headerColor',
        get label() {
          return trans('elements.tableElement.headerTextColorLabel')
        },
        showIf: (props) => props.headerVisible !== false,
        type: 'color',
      },
    ],
    get tab() {
      return trans('elements.tableElement.headerSection')
    },
    get title() {
      return trans('elements.tableElement.headerSection')
    },
  },
  {
    fields: [
      {
        key: 'fontFamily',
        get label() {
          return trans('elements.tableElement.fontFamilyLabel')
        },
        options: FONT_FAMILIES,
        type: 'select',
      },
      {
        key: 'fontSize',
        get label() {
          return trans('elements.tableElement.fontSizeLabel')
        },
        max: 60,
        min: 4,
        step: 0.5,
        type: 'number',
        get unit() {
          return trans('elements.tableElement.fontSizeUnit')
        },
      },
      {
        key: 'color',
        get label() {
          return trans('elements.tableElement.textColorLabel')
        },
        type: 'color',
      },
      {
        key: 'borderColor',
        get label() {
          return trans('elements.tableElement.borderColorLabel')
        },
        type: 'color',
      },
      {
        key: 'borderWidth',
        get label() {
          return trans('elements.tableElement.borderWidthLabel')
        },
        max: 3,
        min: 0.1,
        step: 0.05,
        type: 'number',
        get unit() {
          return trans('elements.tableElement.distanceUnit')
        },
      },
      {
        key: 'padding',
        get label() {
          return trans('elements.tableElement.cellPaddingLabel')
        },
        max: 10,
        min: 0,
        step: 0.5,
        type: 'number',
        get unit() {
          return trans('elements.tableElement.distanceUnit')
        },
      },
      {
        key: 'stripe',
        get label() {
          return trans('elements.tableElement.stripedLabel')
        },
        type: 'boolean',
      },
      {
        key: 'stripeColor',
        get label() {
          return trans('elements.tableElement.stripeColorLabel')
        },
        showIf: (props) => props.stripe === true,
        type: 'color',
      },
    ],
    get tab() {
      return trans('elements.tableElement.styleSection')
    },
    get title() {
      return trans('elements.tableElement.styleSection')
    },
  },
]

export const tableElement = defineElement({
  createProps: () => {
    return {
      borderColor: '#999999',
      borderWidth: 0.2,
      color: '#222222',
      columns: [
        {
          align: 'left',
          title: trans('elements.tableElement.defaultNameColumn'),
          width: 2,
        },
        {
          align: 'center',
          title: trans('elements.tableElement.defaultQuantityColumn'),
          width: 1,
        },
        {
          align: 'left',
          title: trans('elements.tableElement.defaultNotesColumn'),
          width: 1.5,
        },
      ] satisfies TableColumn[],
      fontFamily: 'Microsoft YaHei',
      fontSize: 9,
      headerBackground: '#f0f0f0',
      headerColor: '#111111',
      headerVisible: true,
      padding: 1.5,
      rows: [
        [trans('elements.tableElement.sampleFirstRow'), '2', ''],
        [trans('elements.tableElement.sampleSecondRow'), '1', ''],
      ],
      stripe: false,
      stripeColor: '#f7f7f7',
    }
  },
  defaultSize: { height: 40, width: 120 },
  /** 表格不能缩小到行内容以下：行数 × 单行最小高（行框 + 上下内边距 + 边框）+ 上下外边框；0.1mm 为像素舍入余量 */
  getMinSize({ props }) {
    const tableProps = props as unknown as TableProps
    const rows = Array.isArray(tableProps.rows) ? tableProps.rows : []
    const rowCount = rows.length + (tableProps.headerVisible === false ? 0 : 1)
    const fontSizeMm = ptToMm(Math.max(2, tableProps.fontSize ?? 9))
    const paddingMm = Math.max(0, tableProps.padding ?? 0)
    const borderMm = Math.max(0.1, tableProps.borderWidth ?? 0.2)
    const rowMinHeight =
      fontSizeMm * TABLE_LINE_HEIGHT + paddingMm * 2 + borderMm
    return {
      height: Math.max(1, rowCount * rowMinHeight + borderMm * 2 + 0.1),
      width: borderMm * 2,
    }
  },
  icon: 'table',
  inspectorSections,
  get label() {
    return trans('elements.tableElement.tableSection')
  },
  order: 80,
  resolveBindings({ context, node, warnings }) {
    const props = node.props
    const rowsBinding = node.bindings?.rows
    if (!rowsBinding) {
      return { props }
    }
    const skipKeys = new Set(['rows'])
    const collection = resolvePath(context, rowsBinding)
    if (!Array.isArray(collection)) {
      warnings.add(
        trans('elements.tableElement.rowsBindingFailed', {
          bindingPath: rowsBinding,
        }),
      )
      return { props, skipKeys }
    }
    const columns = Array.isArray(props.columns)
      ? (props.columns as TableColumn[])
      : []
    const rows = collection.map((item, index) => {
      const child = createChildContext(context, {
        collectionPath: rowsBinding,
        index,
        item,
      })
      return columns.map((column) => {
        const bind =
          column.bind || guessColumnBind(String(column.title ?? ''), item)
        if (!bind) {
          return ''
        }
        const value = resolvePath(child, bind)
        if (value === undefined) {
          warnings.add(
            trans('elements.tableElement.columnBindingFailed', {
              bindingPath: rowsBinding,
              columnPath: bind,
              rowNumber: index + 1,
            }),
          )
          return ''
        }
        return value == null ? '' : String(value)
      })
    })
    return { props: { ...props, rows }, skipKeys }
  },
  shortcut: 'g',
  toHtml(ctx) {
    const props = ctx.props as unknown as TableProps
    const styles = buildTableStyles(props)
    const columns = Array.isArray(props.columns) ? props.columns : []
    const rows = Array.isArray(props.rows) ? props.rows : []
    // 样式必须经共享 styleToString 序列化：fontFamily 含双引号，未经转义
    // 会提前终止 style 属性，丢掉 width/table-layout 等后续样式（打印变窄）
    const totalWeight =
      columns.reduce(
        (sum, column) => sum + (column.width > 0 ? column.width : 1),
        0,
      ) || 1
    const escape = (value: unknown) =>
      String(value ?? '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')

    const colgroup = `<colgroup>${columns
      .map(
        (column) =>
          `<col style="width:${(((column.width > 0 ? column.width : 1) / totalWeight) * 100).toFixed(3)}%" />`,
      )
      .join('')}</colgroup>`

    const bodyRowPercent =
      rows.length > 0
        ? 100 / (rows.length + (props.headerVisible ? 1 : 0))
        : 100
    const headerRow =
      props.headerVisible === false
        ? ''
        : `<thead><tr style="height:${(100 / (rows.length + 1)).toFixed(3)}%">${columns
            .map(
              (column) =>
                `<th style="${styleToString({ ...styles.headerCellStyle, textAlign: column.align })}">${escape(column.title)}</th>`,
            )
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
    const totalWeight =
      columns.reduce(
        (sum, column) => sum + (column.width > 0 ? column.width : 1),
        0,
      ) || 1
    const draw = ctx.draw
    const pdf = ctx.pdf

    // 列边界
    const columnXs: number[] = [ctx.node.x]
    let accX = ctx.node.x
    for (const column of columns) {
      accX +=
        (ctx.node.width * (column.width > 0 ? column.width : 1)) / totalWeight
      columnXs.push(accX)
    }
    const rowCount = rows.length + (props.headerVisible ? 1 : 0)
    const rowHeight = ctx.node.height / Math.max(1, rowCount)

    // 背景：表头 + 斑马纹
    let rowY = ctx.node.y
    for (let rowIndex = 0; rowIndex < rowCount; rowIndex++) {
      const isHeader = props.headerVisible && rowIndex === 0
      const isStripe =
        props.stripe &&
        !isHeader &&
        (props.headerVisible ? rowIndex - 1 : rowIndex) % 2 === 1
      let background = 'transparent'
      if (isHeader) {
        background = props.headerBackground
      } else if (isStripe) {
        background = props.stripeColor
      }
      if (background && background !== 'transparent') {
        draw.rect(ctx.node.x, rowY, ctx.node.width, rowHeight, {
          fill: background,
        })
      }
      rowY += rowHeight
    }

    // 网格线
    if (
      props.borderWidth > 0 &&
      props.borderColor &&
      props.borderColor !== 'transparent'
    ) {
      for (let rowIndex = 0; rowIndex <= rowCount; rowIndex++) {
        const y = ctx.node.y + rowIndex * rowHeight
        draw.line(ctx.node.x, y, ctx.node.x + ctx.node.width, y, {
          color: props.borderColor,
          widthMm: props.borderWidth,
        })
      }
      for (let colIndex = 0; colIndex <= columns.length; colIndex++) {
        const x = columnXs[colIndex]
        draw.line(x, ctx.node.y, x, ctx.node.y + ctx.node.height, {
          color: props.borderColor,
          widthMm: props.borderWidth,
        })
      }
    }

    // 单元格文字
    pdf.setFontSize(props.fontSize)
    const padding = props.padding ?? 1.5
    for (let rowIndex = 0; rowIndex < rowCount; rowIndex++) {
      const isHeader = props.headerVisible && rowIndex === 0
      const sourceRow = isHeader
        ? null
        : rows[props.headerVisible ? rowIndex - 1 : rowIndex]
      for (let colIndex = 0; colIndex < columns.length; colIndex++) {
        const column = columns[colIndex]
        let value: null | string | undefined = ''
        if (isHeader) {
          value = column.title
        } else if (sourceRow) {
          value = sourceRow[colIndex]
        }
        if (value == null || value === '') {
          continue
        }
        draw.text({
          align: column.align,
          color: isHeader ? props.headerColor : props.color,
          fontFamily: props.fontFamily,
          fontSizePt: props.fontSize,
          fontWeight: isHeader ? '700' : '400',
          height: rowHeight,
          letterSpacingPt: 0,
          lineHeight: 1.25,
          paddingMm: padding,
          text: String(value),
          verticalAlign: 'middle',
          width: columnXs[colIndex + 1] - columnXs[colIndex],
          x: columnXs[colIndex],
          y: ctx.node.y + rowIndex * rowHeight,
        })
      }
    }
  },
  type: 'table',
})
