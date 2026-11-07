import type { ElementPaginateChunk } from '@/core/element-registry'
import type { InspectorSection, InspectorValueAccessor } from '@/core/types'
/**
 * 表格元素：数据来源（行绑定 → 列字段）+ 列定义 + 表头 + 样式继承 + 打印排版。
 *
 * 渲染统一走 table-layout（布局求值）与 table-render（HTML 输出），
 * 画布预览 / HTML / PDF 三处共用同一份布局结果；打印跨页通过 paginate
 * 能力在文档展开阶段切块，续页自动重复表头、可空白补行、可挂汇总行。
 */

import {
  createChildContext,
  guessColumnBind,
  isPlainObject,
  resolvePath,
} from '@/core/data-context'
import { defineElement } from '@/core/element-registry'
import { propertyBinding } from '@/core/inspector'
import { FONT_FAMILIES } from '@/core/render/text-layout'
import { round } from '@/core/units'
import { trans } from '@/locales/runtime'

import type {
  TableColumn,
  TablePagination,
  TableProps,
  TableSummary,
} from '../shared/table-style'

import {
  buildTableLayout,
  resolveSummaryValues,
  splitTableChunks,
} from '../shared/table-layout'
import { resolveTableMerges, sliceTableMerges } from '../shared/table-merges'
import { renderTableHtml } from '../shared/table-render'
import {
  isVisibleColor,
  lineDashPatternMm,
  normalizeTableProps,
  resolveHeaderHeightMm,
  resolveRowHeightMm,
  resolveTableNaturalHeightMm,
  TABLE_LINE_HEIGHT,
  withSummaryValues,
} from '../shared/table-style'

/** 编辑提交：清掉跨页派生的汇总缓存值，渲染时按最新行集重算 */
function mergeTableProps(
  node: { props: Record<string, unknown> },
  value: Record<string, unknown>,
): { props: Record<string, unknown> } {
  const merged: Record<string, unknown> = { ...node.props, ...value }
  const summary = merged.summary
  if (isPlainObject(summary)) {
    const { values: _values, ...rest } = summary as Record<string, unknown>
    void _values
    merged.summary = rest
  }
  return { props: merged }
}

const tableValue: InspectorValueAccessor = {
  get(node) {
    return node.props
  },
  set(node, value) {
    if (!isPlainObject(value)) {
      throw new Error('Table properties must be an object')
    }
    return mergeTableProps(node, value)
  },
}

/** 汇总行配置：读写 props.summary，控件同时需要列清单做标签 */
const summaryValue: InspectorValueAccessor = {
  get(node) {
    return node.props
  },
  set(node, value) {
    if (!isPlainObject(value)) {
      throw new Error('Table properties must be an object')
    }
    return mergeTableProps(node, value)
  },
}

const headerBoldValue: InspectorValueAccessor = {
  get(node) {
    if (node.props.headerBold === undefined) {
      return 'inherit'
    }
    return node.props.headerBold ? 'bold' : 'normal'
  },
  set(node, value) {
    let headerBold: boolean | undefined
    if (value !== 'inherit') {
      headerBold = value === 'bold'
    }
    return { props: { ...node.props, headerBold } }
  },
}

function alignHOptions(): { label: string; value: string }[] {
  return [
    { label: trans('designer.fieldTable.leftAlignOption'), value: 'left' },
    { label: trans('designer.fieldTable.centerAlignOption'), value: 'center' },
    { label: trans('designer.fieldTable.rightAlignOption'), value: 'right' },
  ]
}

function vAlignOptions(): { label: string; value: string }[] {
  return [
    { label: trans('elements.tableElement.topAlignOption'), value: 'top' },
    {
      label: trans('elements.tableElement.middleAlignOption'),
      value: 'middle',
    },
    {
      label: trans('elements.tableElement.bottomAlignOption'),
      value: 'bottom',
    },
  ]
}

function headerAlignOptions(): { label: string; value: string }[] {
  return [
    {
      label: trans('elements.tableElement.headerFollowColumnOption'),
      value: '',
    },
    ...alignHOptions(),
  ]
}

const inspectorSections: InspectorSection[] = [
  {
    advanced: true,
    fields: [
      {
        help: trans('elements.tableElement.heightModeHint'),
        key: 'heightMode',
        get label() {
          return trans('elements.tableElement.heightModeLabel')
        },
        options: [
          {
            label: trans('elements.tableElement.heightModeAutoOption'),
            value: 'auto',
          },
          {
            label: trans('elements.tableElement.heightModeFixedOption'),
            value: 'fixed',
          },
        ],
        type: 'select',
      },
      {
        key: 'minRowHeightMm',
        get label() {
          return trans('elements.tableElement.minRowHeightLabel')
        },
        max: 60,
        min: 0,
        showIf: (props) => props.heightMode === 'auto',
        step: 0.5,
        type: 'number',
        get unit() {
          return trans('elements.tableElement.distanceUnit')
        },
      },
    ],
    get tab() {
      return trans('elements.tableElement.basicTab')
    },
    get title() {
      return trans('elements.tableElement.basicSection')
    },
  },
  {
    advanced: true,
    fields: [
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
      {
        controlProps: {},
        key: 'dataPreview',
        get label() {
          return trans('elements.tableElement.dataPreviewLabel')
        },
        stacked: true,
        type: 'tableDataPreview',
      },
      {
        key: 'nullText',
        get label() {
          return trans('elements.tableElement.nullTextLabel')
        },
        placeholder: trans('elements.tableElement.nullTextPlaceholder'),
        type: 'string',
      },
    ],
    get tab() {
      return trans('elements.tableElement.dataTab')
    },
    get title() {
      return trans('elements.tableElement.dataSection')
    },
  },
  {
    advanced: true,
    fields: [
      {
        // 绑定目标与字段 key 不同：列定义绑定的实际是 bindings.rows，
        // 声明后属性面板自动提供数据源绑定入口（未绑定时列无法选取字段）
        binding: {
          ...propertyBinding('collection', 'rows'),
          formatHint(path) {
            return trans('designer.inspectorField.rowBindingHint', {
              bindingPath: path,
            })
          },
        },
        controlProps: { tableMode: 'structure' },
        key: 'columns',
        get label() {
          return trans('elements.tableElement.columnsLabel')
        },
        stacked: true,
        type: 'table',
        value: tableValue,
      },
    ],
    get tab() {
      return trans('elements.tableElement.columnsTab')
    },
    get title() {
      return trans('elements.tableElement.columnsLabel')
    },
  },
  {
    advanced: true,
    fields: [
      {
        key: 'headerHeightMode',
        get label() {
          return trans('elements.tableElement.headerHeightModeLabel')
        },
        options: [
          { label: trans('elements.tableElement.autoOption'), value: 'auto' },
          {
            label: trans('elements.tableElement.fixedOption'),
            value: 'fixed',
          },
        ],
        showIf: (props) => props.headerVisible !== false,
        type: 'select',
      },
      {
        key: 'headerHeightMm',
        get label() {
          return trans('elements.tableElement.headerHeightLabel')
        },
        max: 60,
        min: 1,
        showIf: (props) =>
          props.headerVisible !== false && props.headerHeightMode === 'fixed',
        step: 0.5,
        type: 'number',
        get unit() {
          return trans('elements.tableElement.distanceUnit')
        },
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
        key: 'headerFontFamily',
        get label() {
          return trans('elements.tableElement.fontFamilyLabel')
        },
        options: FONT_FAMILIES,
        showIf: (props) => props.headerVisible !== false,
        type: 'select',
      },
      {
        key: 'headerFontSize',
        get label() {
          return trans('elements.tableElement.fontSizeLabel')
        },
        max: 60,
        min: 4,
        showIf: (props) => props.headerVisible !== false,
        step: 0.5,
        type: 'number',
        get unit() {
          return trans('elements.tableElement.fontSizeUnit')
        },
      },
      {
        key: 'headerBold',
        get label() {
          return trans('elements.tableElement.headerBoldLabel')
        },
        options: [
          {
            get label() {
              return trans('elements.tableElement.headerFollowColumnOption')
            },
            value: 'inherit',
          },
          {
            get label() {
              return trans('elements.tableElement.headerBoldLabel')
            },
            value: 'bold',
          },
          {
            get label() {
              return trans('elements.tableElement.headerNormalOption')
            },
            value: 'normal',
          },
        ],
        showIf: (props) => props.headerVisible !== false,
        type: 'select',
        value: headerBoldValue,
      },
      {
        key: 'headerColor',
        get label() {
          return trans('elements.tableElement.headerTextColorLabel')
        },
        showIf: (props) => props.headerVisible !== false,
        type: 'color',
      },
      {
        key: 'headerAlign',
        get label() {
          return trans('elements.tableElement.headerAlignLabel')
        },
        options: headerAlignOptions(),
        showIf: (props) => props.headerVisible !== false,
        type: 'select',
      },
      {
        key: 'headerVAlign',
        get label() {
          return trans('elements.tableElement.headerVAlignLabel')
        },
        options: vAlignOptions(),
        showIf: (props) => props.headerVisible !== false,
        type: 'select',
      },
      {
        key: 'headerPaddingMm',
        get label() {
          return trans('elements.tableElement.headerPaddingLabel')
        },
        max: 10,
        min: 0,
        showIf: (props) => props.headerVisible !== false,
        step: 0.5,
        type: 'number',
        get unit() {
          return trans('elements.tableElement.distanceUnit')
        },
      },
      {
        key: 'headerWrap',
        get label() {
          return trans('elements.tableElement.headerWrapLabel')
        },
        showIf: (props) => props.headerVisible !== false,
        type: 'boolean',
      },
      {
        controlProps: { sideMode: 'headerBottom' },
        key: 'borders.headerBottom',
        get label() {
          return trans('elements.tableElement.headerBottomBorderLabel')
        },
        showIf: (props) => props.headerVisible !== false,
        stacked: true,
        type: 'tableBorders',
      },
    ],
    get tab() {
      return trans('elements.tableElement.columnsTab')
    },
    get title() {
      return trans('elements.tableElement.headerTab')
    },
  },
  {
    fields: [
      {
        key: 'background',
        get label() {
          return trans('elements.tableElement.backgroundLabel')
        },
        type: 'color',
      },
      {
        advanced: true,
        controlProps: {},
        key: 'borders',
        get label() {
          return trans('elements.tableElement.bordersLabel')
        },
        stacked: true,
        type: 'tableBorders',
      },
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
        advanced: true,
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
        advanced: true,
        key: 'stripe',
        get label() {
          return trans('elements.tableElement.stripedLabel')
        },
        type: 'boolean',
      },
      {
        advanced: true,
        key: 'stripeColor',
        get label() {
          return trans('elements.tableElement.stripeColorLabel')
        },
        showIf: (props) => props.stripe === true,
        type: 'color',
      },
    ],
    get tab() {
      return trans('elements.tableElement.styleTab')
    },
    get title() {
      return trans('elements.tableElement.styleTab')
    },
  },
  {
    advanced: true,
    fields: [
      {
        get help() {
          return trans('elements.tableElement.crossPageHelp')
        },
        key: 'pagination.crossPage',
        get label() {
          return trans('elements.tableElement.crossPageLabel')
        },
        type: 'boolean',
      },
      {
        key: 'pagination.repeatHeader',
        get label() {
          return trans('elements.tableElement.repeatHeaderLabel')
        },
        showIf: (props) =>
          props.heightMode === 'auto' && paginationOf(props).crossPage,
        type: 'boolean',
      },
      {
        key: 'pagination.positionMode',
        get label() {
          return trans('elements.tableElement.positionModeLabel')
        },
        options: [
          {
            get label() {
              return trans('elements.tableElement.positionFixedOption')
            },
            value: 'fixed',
          },
          {
            get label() {
              return trans('elements.tableElement.positionFlowOption')
            },
            value: 'flow',
          },
        ],
        showIf: (props) =>
          props.heightMode === 'auto' && paginationOf(props).crossPage,
        type: 'select',
      },
      {
        help: trans('elements.tableElement.rowsPerPageHint'),
        key: 'pagination.rowsPerPage',
        get label() {
          return trans('elements.tableElement.rowsPerPageLabel')
        },
        max: 500,
        min: 0,
        showIf: (props) =>
          props.heightMode === 'auto' && paginationOf(props).crossPage,
        step: 1,
        type: 'number',
      },
      {
        get help() {
          return trans('elements.tableElement.fillEmptyRowsHelp')
        },
        key: 'pagination.fillEmptyRows',
        get label() {
          return trans('elements.tableElement.fillEmptyRowsLabel')
        },
        showIf: (props) =>
          props.heightMode === 'auto' &&
          paginationOf(props).crossPage &&
          paginationOf(props).rowsPerPage > 0,
        type: 'boolean',
      },
      {
        key: 'summary.enabled',
        get label() {
          return trans('elements.tableElement.summaryEnabledLabel')
        },
        type: 'boolean',
      },
      {
        key: 'summary.position',
        get label() {
          return trans('elements.tableElement.summaryPositionLabel')
        },
        options: [
          {
            label: trans('elements.tableElement.summaryTopOption'),
            value: 'top',
          },
          {
            label: trans('elements.tableElement.summaryBottomOption'),
            value: 'bottom',
          },
        ],
        showIf: (props) => summaryOf(props).enabled,
        type: 'select',
      },
      {
        key: 'summary.scope',
        get label() {
          return trans('elements.tableElement.summaryScopeLabel')
        },
        options: [
          {
            label: trans('elements.tableElement.summaryScopeEachPageOption'),
            value: 'eachPage',
          },
          {
            label: trans('elements.tableElement.summaryScopeLastPageOption'),
            value: 'lastPage',
          },
        ],
        showIf: (props) => summaryOf(props).enabled,
        type: 'select',
      },
      {
        key: 'summary.style.bold',
        get label() {
          return trans('elements.tableElement.summaryBoldLabel')
        },
        showIf: (props) => summaryOf(props).enabled,
        type: 'boolean',
      },
      {
        key: 'summary.style.color',
        get label() {
          return trans('elements.tableElement.summaryColorLabel')
        },
        showIf: (props) => summaryOf(props).enabled,
        type: 'color',
      },
      {
        key: 'summary.style.background',
        get label() {
          return trans('elements.tableElement.summaryBackgroundLabel')
        },
        showIf: (props) => summaryOf(props).enabled,
        type: 'color',
      },
      {
        controlProps: { tableMode: 'summary' },
        key: 'summary',
        get label() {
          return trans('elements.tableElement.summaryColumnsLabel')
        },
        showIf: (props) => summaryOf(props).enabled,
        stacked: true,
        type: 'table',
        value: summaryValue,
      },
    ],
    get tab() {
      return trans('elements.tableElement.printTab')
    },
    get title() {
      return trans('elements.tableElement.printTab')
    },
  },
]

function asTableProps(props: Record<string, unknown>): TableProps {
  return normalizeTableProps(props) as unknown as TableProps
}

/** showIf 谓词里读取嵌套 props 的类型收窄助手 */
function paginationOf(props: Record<string, unknown>): TablePagination {
  return asTableProps(props).pagination
}

function summaryOf(props: Record<string, unknown>): TableSummary {
  return asTableProps(props).summary
}

export const tableElement = defineElement({
  createProps: () => {
    return normalizeTableProps({
      background: '#ffffff',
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
      headerAlign: '',
      headerBackground: '#f0f0f0',
      headerColor: '#111111',
      headerVisible: true,
      heightMode: 'auto',
      minRowHeightMm: 0,
      nullText: '',
      padding: 1.5,
      rows: [
        [trans('elements.tableElement.sampleFirstRow'), '2', ''],
        [trans('elements.tableElement.sampleSecondRow'), '1', ''],
      ],
      stripe: false,
      stripeColor: '#f7f7f7',
    })
  },
  defaultSize: { height: 40, width: 120 },
  /**
   * 表格不能缩小到内容以下：表头 + 行 + 汇总的自然高度。
   * 最小高度必须与内容自然高度严格相等（不加安全余量）：auto 模式下表格按
   * 内容渲染，余量会变成拖到最小时定界框底部永远贴不住表格的空白。
   */
  getMinSize({ props }) {
    const tableProps = asTableProps(props)
    const rowCount = Array.isArray(tableProps.rows) ? tableProps.rows.length : 0
    return {
      height: Math.max(
        1,
        resolveTableNaturalHeightMm(tableProps, Math.max(1, rowCount)),
      ),
      width: (tableProps.borders?.outer?.width ?? 0.2) * 2,
    }
  },
  icon: 'table',
  inspectorSections,
  get label() {
    return trans('elements.tableElement.tableSection')
  },
  /** auto 高度模式：属性变化后高度跟随表头 + 行 + 汇总的自然高度 */
  measureSize({ props }) {
    const tableProps = asTableProps(props)
    if (tableProps.heightMode !== 'auto') {
      return {}
    }
    const rowCount = Array.isArray(tableProps.rows) ? tableProps.rows.length : 0
    return {
      height: round(resolveTableNaturalHeightMm(tableProps, rowCount), 2),
    }
  },
  normalizeProps: (props) => normalizeTableProps(props),
  order: 80,
  /** 打印跨页：按可用页高切块，块 0 留原页、其余块由文档展开生成延续页 */
  paginate({ node, page, props }) {
    const tableProps = asTableProps(props)
    const availableHeightMm = Math.max(1, page.height - node.y)
    const continuationY =
      tableProps.pagination.positionMode === 'flow' ? 0 : node.y
    const chunks = splitTableChunks(
      tableProps,
      availableHeightMm,
      Math.max(1, page.height - continuationY),
    )
    if (!chunks || chunks.length === 0) {
      return null
    }
    const allRows = Array.isArray(tableProps.rows) ? tableProps.rows : []
    const merges = resolveTableMerges(tableProps)
    const results: ElementPaginateChunk[] = chunks.map((chunk, index) => {
      const chunkRows = chunk.rows.map((row) => {
        return [...row]
      })
      for (const merge of merges) {
        if (
          merge.row < chunk.startRow &&
          merge.row + merge.rowspan > chunk.startRow &&
          chunkRows.length > 0
        ) {
          chunkRows[0][merge.col] = allRows[merge.row]?.[merge.col] ?? ''
        }
      }
      // 汇总语义：末页 = 全量合计；每页 = 当页小计。值随块下发，渲染期不再重算
      const summaryValues = chunk.showSummary
        ? resolveSummaryValues(
            tableProps,
            tableProps.summary.scope === 'eachPage' ? chunk.rows : allRows,
          )
        : undefined
      return {
        height: chunk.heightMm,
        props: {
          ...tableProps,
          headerVisible: chunk.showHeader,
          resolvedMerges: sliceTableMerges(
            merges,
            chunk.startRow,
            chunk.rows.length,
          ),
          rowOffset: chunk.startRow,
          rows: chunkRows,
          sourceRows: undefined,
          summary: withSummaryValues(
            { ...tableProps.summary, enabled: chunk.showSummary },
            summaryValues ?? [],
          ),
        },
        y: index === 0 ? node.y : continuationY,
      }
    })
    return results
  },
  resolveBindings({ context, node, warnings }) {
    const props = asTableProps(node.props) as unknown as Record<string, unknown>
    const rowsBinding = node.bindings?.rows
    if (!rowsBinding) {
      // 未绑定时打印输出就是设计时默认数据：显式告知，避免"数据源里加了大量
      // 数据、打印却只有默认几行"的困惑（有意使用静态表格时忽略即可）
      warnings.add(trans('elements.tableElement.rowsUnboundWarning'))
      return { props: node.props }
    }
    const skipKeys = new Set(['mergeRules', 'rows', 'sourceRows'])
    const collection = resolvePath(context, rowsBinding)
    if (!Array.isArray(collection)) {
      warnings.add(
        trans('elements.tableElement.rowsBindingFailed', {
          bindingPath: rowsBinding,
        }),
      )
      return { props, skipKeys }
    }
    const columns = Array.isArray(props.columns) ? props.columns : []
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
    // 固定高度不参与跨页：解析行明显超出定界框时提示切换自动高度
    if (
      props.heightMode !== 'auto' &&
      rows.length > 0 &&
      resolveTableNaturalHeightMm(props as unknown as TableProps, rows.length) >
        node.height + 0.5
    ) {
      warnings.add(trans('elements.tableElement.fixedHeightWarning'))
    }
    return { props: { ...props, rows, sourceRows: collection }, skipKeys }
  },
  shortcut: 'g',
  toHtml(ctx) {
    const props = asTableProps(ctx.props)
    // 样式必须经共享 styleToString 序列化：fontFamily 含双引号，未经转义
    // 会提前终止 style 属性（renderTableHtml 内部统一处理）
    return renderTableHtml(props, {
      elementHeightMm: ctx.node.height,
      elementWidthMm: ctx.node.width,
    })
  },
  toPdf(ctx) {
    const props = asTableProps(ctx.props)
    if (isVisibleColor(props.background)) {
      ctx.draw.rect(ctx.node.x, ctx.node.y, ctx.node.width, ctx.node.height, {
        fill: props.background,
      })
    }
    const columns = Array.isArray(props.columns) ? props.columns : []
    const allRows = Array.isArray(props.rows) ? props.rows : []
    const draw = ctx.draw

    // 禁止跨页时按可用高度裁剪数据行（HTML 侧由裁剪容器兜底）
    let rows = allRows
    if (props.heightMode === 'auto' && props.pagination.crossPage === false) {
      const rowHeightMm = resolveRowHeightMm(props)
      const available =
        ctx.node.height -
        resolveHeaderHeightMm(props) -
        (props.summary.enabled ? rowHeightMm : 0)
      rows = allRows.slice(0, Math.max(0, Math.floor(available / rowHeightMm)))
    }

    const layout = buildTableLayout(props, {
      elementHeightMm: ctx.node.height,
      elementWidthMm: ctx.node.width,
      rows,
    })

    // 列 / 行边界（页面坐标 mm）
    const colXs: number[] = [ctx.node.x]
    let accX = ctx.node.x
    for (const width of layout.colWidthsMm) {
      accX += width
      colXs.push(accX)
    }
    const rowYs: number[] = [ctx.node.y]
    let accY = ctx.node.y
    for (const row of layout.rows) {
      accY += row.heightMm
      rowYs.push(accY)
    }

    const regionRect = function (cell: {
      col: number
      colSpan: number
      row: number
      rowSpan: number
    }) {
      return {
        height: rowYs[cell.row + cell.rowSpan] - rowYs[cell.row],
        width: colXs[cell.col + cell.colSpan] - colXs[cell.col],
        x: colXs[cell.col],
        y: rowYs[cell.row],
      }
    }

    // 1. 背景：表头 / 汇总 / 斑马纹 / 列与单元格覆盖
    for (const row of layout.rows) {
      for (const cell of row.cells) {
        let background: null | string = null
        if (row.kind === 'header') {
          background = props.headerBackground
        } else if (
          row.kind === 'body' &&
          props.stripe &&
          cell.sourceRowIndex % 2 === 1
        ) {
          background = props.stripeColor
        }
        const overrideBackground = cell.override?.background
        const columnBackground =
          row.kind === 'body' ? cell.column.background : undefined
        background = overrideBackground ?? columnBackground ?? background ?? ''
        if (background && background !== 'transparent') {
          const rect = regionRect(cell)
          draw.rect(rect.x, rect.y, rect.width, rect.height, {
            fill: background,
          })
        }
      }
    }

    // 2. 边框：按合并区域四边绘制，同一条边只画一次
    const drawnEdges = new Set<string>()
    for (const row of layout.rows) {
      for (const cell of row.cells) {
        const rect = regionRect(cell)
        const colEnd = cell.col + cell.colSpan
        const rowEnd = cell.row + cell.rowSpan
        const drawEdge = function (
          key: string,
          style: null | {
            color: string
            style: 'dashed' | 'dotted' | 'solid'
            width: number
          },
          x1: number,
          y1: number,
          x2: number,
          y2: number,
        ): void {
          if (!style || style.width <= 0 || drawnEdges.has(key)) {
            return
          }
          if (!style.color || style.color === 'transparent') {
            return
          }
          drawnEdges.add(key)
          draw.line(x1, y1, x2, y2, {
            color: style.color,
            dashMm: lineDashPatternMm(style.style),
            widthMm: style.width,
          })
        }
        drawEdge(
          `h:${cell.row}:${cell.col}-${colEnd}`,
          cell.edges.top,
          rect.x,
          rect.y,
          rect.x + rect.width,
          rect.y,
        )
        drawEdge(
          `h:${rowEnd}:${cell.col}-${colEnd}`,
          cell.edges.bottom,
          rect.x,
          rect.y + rect.height,
          rect.x + rect.width,
          rect.y + rect.height,
        )
        drawEdge(
          `v:${cell.col}:${cell.row}-${rowEnd}`,
          cell.edges.left,
          rect.x,
          rect.y,
          rect.x,
          rect.y + rect.height,
        )
        drawEdge(
          `v:${colEnd}:${cell.row}-${rowEnd}`,
          cell.edges.right,
          rect.x + rect.width,
          rect.y,
          rect.x + rect.width,
          rect.y + rect.height,
        )
      }
    }

    // 3. 单元格文字：区域盒内对齐绘制（draw.text 内部自动换行）
    const padding = props.padding ?? 1.5
    for (const row of layout.rows) {
      const isHeader = row.kind === 'header'
      for (const cell of row.cells) {
        if (!cell.text) {
          continue
        }
        const rect = regionRect(cell)
        const resolved = {
          align:
            cell.override?.align ??
            (isHeader
              ? props.headerAlign || cell.column.align
              : cell.column.align),
          bold:
            cell.override?.bold ??
            (isHeader
              ? (props.headerBold ?? cell.column.bold ?? true)
              : (cell.column.bold ?? false)),
          color:
            cell.override?.color ??
            (isHeader ? props.headerColor : (cell.column.color ?? props.color)),
          fontFamily: isHeader
            ? (props.headerFontFamily ?? props.fontFamily)
            : props.fontFamily,
          fontSizePt: isHeader
            ? (props.headerFontSize ?? props.fontSize)
            : (cell.column.fontSize ?? props.fontSize),
          paddingMm: isHeader ? (props.headerPaddingMm ?? padding) : padding,
          verticalAlign:
            cell.override?.vAlign ??
            (isHeader
              ? (props.headerVAlign ?? 'middle')
              : (cell.column.vAlign ?? 'middle')),
        }
        draw.text({
          align: resolved.align as 'center' | 'left' | 'right',
          color: resolved.color,
          fontFamily: resolved.fontFamily,
          fontSizePt: resolved.fontSizePt,
          fontWeight: resolved.bold ? '700' : '400',
          height: rect.height,
          letterSpacingPt: 0,
          lineHeight: TABLE_LINE_HEIGHT,
          paddingMm: resolved.paddingMm,
          text: cell.text,
          verticalAlign: resolved.verticalAlign as 'bottom' | 'middle' | 'top',
          width: rect.width,
          x: rect.x,
          y: rect.y,
        })
      }
    }
  },
  type: 'table',
})
