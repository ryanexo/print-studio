import type {
  ElementPaginateChunk,
  ElementPaginateContext,
} from '../../core/element-registry'
import type {
  ElementNode,
  InspectorField,
  InspectorSection,
  InspectorValueAccessor,
} from '../../core/types'
/**
 * 表格元素：数据来源（行绑定 → 列字段）+ 列定义 + 表头 + 样式继承 + 打印排版。
 *
 * 渲染统一走 table-layout（布局求值）与 table-render（HTML 输出），
 * 画布使用独立静态预览属性，HTML / PDF 使用实际数据；打印跨页通过 paginate
 * 能力在文档展开阶段切块，续页自动重复表头、可空白补行、可挂汇总行。
 */
import type {
  TableColumn,
  TablePagination,
  TableProps,
  TableSummary,
} from '../table/table-style'

import {
  createChildContext,
  guessColumnBind,
  isPlainObject,
  resolvePath,
} from '../../core/data-context'
import { defineElement } from '../../core/element-registry'
import { readInspectorValue, writePropsPatch } from '../../core/inspector'
import { getPageContentRect } from '../../core/page-layout'
import { drainRenderSteps } from '../../core/render/render-task'
import { FONT_FAMILIES } from '../../core/render/text-layout'
import { trans } from '../../locales/runtime'
import {
  horizontalAlignOptions,
  verticalAlignOptions,
} from '../shared/alignment-options'
import { FONT_SIZE_PRESETS } from '../shared/font-size-presets'
import { textWrapField } from '../shared/text-wrap-option'
import {
  resolveTableBodyStyle,
  resolveTableCellStyle,
  resolveTableHeaderStyle,
} from '../table/table-cell-style'
import {
  CONTINUATION_PRESENTATION_KEYS,
  reconcileTableContinuation,
  resolveTableContinuation,
  updateTableContinuationPresentation,
} from '../table/table-continuation'
import {
  buildTableGrid,
  buildTableLayout,
  resolveSummaryValues,
  splitTableChunkSteps,
} from '../table/table-layout'
import { resolveTableMerges, sliceTableMerges } from '../table/table-merges'
import {
  resolveOverflowMessageAlignment,
  resolveTableOverflow,
} from '../table/table-overflow'
import { renderTablePdf } from '../table/table-pdf-render'
import {
  createStaticTableContentPreviewProps,
  createTablePreviewProps,
  getTableRemainingPageHeight,
  measureTablePreview,
  resolveTablePreviewCapacity,
  tableShowsCapacity,
} from '../table/table-preview'
import { renderTableHtml } from '../table/table-render'
import {
  asTableProps,
  normalizeTableProps,
  resolveHeaderHeightMm,
  resolveSummaryHeightMm,
  resolveTableBorderHeightMm,
  resolveTableNaturalHeightMm,
  withSummaryValues,
} from '../table/table-style'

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

/** 表格结构控件（行 / 列 / 合并规则）共用的值访问器：以整个 props 读写 */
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

/** 表头加粗的三态访问器：`inherit` 跟随列样式，bold / normal 显式指定 */
const headerBoldValue: InspectorValueAccessor = {
  get(node) {
    if (node.props.headerBold == null) {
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

const appearancePanelGroup = {
  id: 'table-appearance',
  get title() {
    return trans('elements.tableElement.tableStyleTab')
  },
}

const inspectorSections: InspectorSection[] = [
  {
    advanced: true,
    fields: [
      {
        key: 'overflow.enabled',
        get label() {
          return trans('elements.tableElement.overflowEnabled')
        },
        type: 'boolean',
      },
      {
        key: 'overflow.threshold',
        get label() {
          return trans('elements.tableElement.overflowThreshold')
        },
        min: 1,
        showIf: (props) => asTableProps(props).overflow.enabled,
        step: 1,
        type: 'number',
      },
      {
        key: 'overflow.message',
        get label() {
          return trans('elements.tableElement.overflowMessage')
        },
        showIf: (props) => asTableProps(props).overflow.enabled,
        type: 'string',
      },
      {
        iconChoiceInheritance: {
          getEffectiveValue(node) {
            return resolveOverflowMessageAlignment(asTableProps(node.props))
              .align
          },
          get label() {
            return trans('elements.tableElement.followBodyAlignmentOption')
          },
          value: '',
        },
        key: 'overflow.messageAlign',
        get label() {
          return trans('elements.tableElement.overflowMessageAlign')
        },
        get options() {
          return horizontalAlignOptions()
        },
        showIf: (props) => asTableProps(props).overflow.enabled,
        type: 'iconChoice',
      },
      {
        iconChoiceInheritance: {
          getEffectiveValue(node) {
            return resolveOverflowMessageAlignment(asTableProps(node.props))
              .vAlign
          },
          get label() {
            return trans('elements.tableElement.followBodyAlignmentOption')
          },
          value: '',
        },
        key: 'overflow.messageVAlign',
        get label() {
          return trans('elements.tableElement.overflowMessageVAlign')
        },
        get options() {
          return verticalAlignOptions()
        },
        showIf: (props) => asTableProps(props).overflow.enabled,
        type: 'iconChoice',
      },
      {
        key: 'overflow.scope',
        get label() {
          return trans('elements.tableElement.overflowScope')
        },
        options: [
          {
            get label() {
              return trans('elements.tableElement.overflowAll')
            },
            value: 'all',
          },
          {
            get label() {
              return trans('elements.tableElement.overflowRemaining')
            },
            value: 'remaining',
          },
        ],
        showIf: (props) => asTableProps(props).overflow.enabled,
        type: 'select',
      },
      {
        key: 'overflow',
        get label() {
          return trans('elements.tableElement.overflowLayout')
        },
        showIf: (props) => asTableProps(props).overflow.enabled,
        type: 'tableContinuationLayout',
      },
    ],
    hint(node) {
      const props = asTableProps(node.props)
      if (!props.overflow.enabled) {
        return trans('elements.tableElement.overflowIntroHint')
      }

      const hints = [
        trans('elements.tableElement.overflowHomeHint'),
        trans(
          props.overflow.scope === 'remaining'
            ? 'elements.tableElement.overflowRemainingHint'
            : 'elements.tableElement.overflowAllHint',
          { count: props.overflow.threshold },
        ),
        trans('elements.tableElement.overflowLayoutHint'),
      ]
      if (props.heightMode !== 'auto') {
        hints.push(trans('elements.tableElement.overflowFixedHeightHint'))
      } else if (props.pagination.crossPage) {
        hints.push(trans('elements.tableElement.overflowPaginationHint'))
      }
      hints.push(trans('elements.tableElement.overflowRecommendedHint'))

      return hints.join('\n')
    },
    get tab() {
      return trans('elements.tableElement.printTab')
    },
    get title() {
      return trans('elements.tableElement.overflowSection')
    },
    workspace: { group: 'print', region: 'table' },
  },
  {
    advanced: true,
    fields: [
      {
        key: 'heightMode',
        get label() {
          return trans('elements.tableElement.heightModeLabel')
        },
        options: [
          {
            get label() {
              return trans('elements.tableElement.autoOption')
            },
            value: 'auto',
          },
          {
            get label() {
              return trans('elements.tableElement.fixedOption')
            },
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
    panel: { primary: ['heightMode', 'minRowHeightMm'] },
    get tab() {
      return trans('elements.tableElement.tableStyleTab')
    },
    get title() {
      return trans('elements.tableElement.basicSection')
    },
    workspace: {
      group: 'structure',
      id: 'size',
      region: 'body',
    },
  },
  {
    advanced: true,
    fields: [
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
      return trans('elements.tableElement.settingsBasicTab')
    },
    get title() {
      return trans('elements.tableElement.emptyValueSection')
    },
    get workspace() {
      const blank = trans('designer.tableWorkspace.emptyWord')
      return {
        choices: {
          key: 'nullText',
          options: [
            { label: trans('designer.tableWorkspace.keepEmpty'), value: '' },
            {
              label: trans('designer.tableWorkspace.showPlaceholder', {
                placeholder: '-',
              }),
              value: '-',
            },
            {
              label: trans('designer.tableWorkspace.showPlaceholder', {
                placeholder: blank,
              }),
              value: blank,
            },
          ],
        },
        group: 'basic',
        id: 'empty',
        region: 'empty',
      }
    },
  },
  {
    advanced: true,
    fields: [
      {
        controlProps: { tableMode: 'structure' },
        key: 'columns',
        label: '',
        stacked: true,
        type: 'table',
        value: tableValue,
      },
      {
        key: 'headerVisible',
        get label() {
          return trans('elements.tableElement.showHeaderLabel')
        },
        showIf: () => false,
        type: 'boolean',
      },
    ],
    get tab() {
      return trans('elements.tableElement.columnsTab')
    },
    get title() {
      return trans('elements.tableElement.columnsLabel')
    },
    workspace: { group: 'structure', id: 'columns', region: 'table' },
  },
  {
    advanced: true,
    fields: [
      {
        controlProps: { tableMode: 'mergeRules' },
        key: 'mergeRules',
        label: '',
        stacked: true,
        type: 'table',
        value: tableValue,
      },
    ],
    get tab() {
      return trans('elements.tableElement.columnsTab')
    },
    get title() {
      return trans('elements.tableElement.mergeRulesLabel')
    },
    workspace: { group: 'structure', region: 'body' },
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
        value: {
          get(node) {
            return node.props.headerHeightMode ?? 'auto'
          },
          set(node, value) {
            return { props: { ...node.props, headerHeightMode: value } }
          },
        },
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
    ],
    get tab() {
      return trans('elements.tableElement.headerTab')
    },
    get title() {
      return trans('elements.tableElement.headerHeightSection')
    },
    workspace: { group: 'structure', id: 'header-height', region: 'header' },
  },
  {
    advanced: true,
    fields: [
      {
        key: 'headerBackground',
        get label() {
          return trans('elements.tableElement.headerBackgroundLabel')
        },
        showIf: (props) => props.headerVisible !== false,
        type: 'color',
      },
      {
        controlProps: { fallbackKey: 'fontFamily', kind: 'font' },
        key: 'headerFontFamily',
        get label() {
          return trans('elements.tableElement.fontFamilyLabel')
        },
        options: FONT_FAMILIES,
        showIf: (props) => props.headerVisible !== false,
        type: 'tableInheritedStyle',
      },
      {
        controlProps: { fallbackKey: 'fontSize', kind: 'number' },
        key: 'headerFontSize',
        get label() {
          return trans('elements.tableElement.fontSizeLabel')
        },
        max: 60,
        min: 4,
        numberPresets: FONT_SIZE_PRESETS,
        showIf: (props) => props.headerVisible !== false,
        step: 0.5,
        type: 'tableInheritedStyle',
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
    ],
    get tab() {
      return trans('elements.tableElement.headerTab')
    },
    get title() {
      return trans('elements.tableElement.headerTextStyleSection')
    },
    workspace: { group: 'appearance', region: 'header' },
  },
  {
    advanced: true,
    fields: [
      {
        iconChoiceInheritance: {
          getEffectiveValue(node) {
            const props = {
              ...asTableProps(node.props),
              headerAlign: '' as const,
            }
            const directions = new Set(
              props.columns.map((column) => {
                return resolveTableHeaderStyle(props, column).align
              }),
            )
            return directions.size === 1
              ? directions.values().next().value
              : undefined
          },
          get label() {
            return trans('elements.tableElement.headerFollowColumnOption')
          },
          value: '',
        },
        key: 'headerAlign',
        get label() {
          return trans('elements.tableElement.headerAlignLabel')
        },
        get options() {
          return horizontalAlignOptions()
        },
        showIf: (props) => props.headerVisible !== false,
        type: 'iconChoice',
      },
      {
        key: 'headerVAlign',
        get label() {
          return trans('elements.tableElement.headerVAlignLabel')
        },
        get options() {
          return verticalAlignOptions()
        },
        showIf: (props) => props.headerVisible !== false,
        type: 'iconChoice',
        value: {
          get(node) {
            return node.props.headerVAlign ?? 'middle'
          },
          set(node, value) {
            return { props: { ...node.props, headerVAlign: value } }
          },
        },
      },
      {
        controlProps: { fallbackKey: 'padding', kind: 'number' },
        key: 'headerPaddingMm',
        get label() {
          return trans('elements.tableElement.headerPaddingLabel')
        },
        max: 10,
        min: 0,
        showIf: (props) => props.headerVisible !== false,
        step: 0.5,
        type: 'tableInheritedStyle',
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
        value: {
          get(node) {
            return node.props.headerWrap ?? true
          },
          set(node, value) {
            return { props: { ...node.props, headerWrap: value } }
          },
        },
      },
    ],
    get tab() {
      return trans('elements.tableElement.headerTab')
    },
    get title() {
      return trans('elements.tableElement.headerLayoutSection')
    },
    workspace: { group: 'appearance', region: 'header' },
  },
  {
    advanced: true,
    fields: [
      {
        controlProps: { inheritable: true },
        key: 'headerBorders',
        label: '',
        showIf: (props) => props.headerVisible !== false,
        stacked: true,
        type: 'tableBorders',
      },
    ],
    get tab() {
      return trans('elements.tableElement.headerTab')
    },
    get title() {
      return trans('elements.tableElement.headerBordersSection')
    },
    workspace: { group: 'appearance', region: 'header' },
  },
  {
    advanced: true,
    fields: [
      {
        key: 'pagination.repeatHeader',
        get label() {
          return trans('elements.tableElement.repeatHeaderLabel')
        },
        showIf: (props) =>
          props.headerVisible !== false &&
          props.heightMode === 'auto' &&
          paginationOf(props).crossPage,
        type: 'boolean',
      },
    ],
    get tab() {
      return trans('elements.tableElement.printTab')
    },
    get title() {
      return trans('elements.tableElement.headerPaginationSection')
    },
    workspace: { group: 'print', region: 'header' },
  },
  {
    fields: [
      {
        batchEditable: true,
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
        presentation: 'inset',
        stacked: true,
        type: 'tableBorders',
      },
    ],
    panel: { secondary: appearancePanelGroup },
    get tab() {
      return trans('elements.tableElement.tableStyleTab')
    },
    get title() {
      return trans('elements.tableElement.appearanceSection')
    },
    get workspace() {
      return {
        group: 'appearance',
        keywords: [
          trans('designer.tableWorkspace.borderKeywords'),
          trans('designer.tableWorkspace.borderMode'),
        ],
        region: 'table',
      }
    },
  },
  {
    fields: [
      {
        batchEditable: true,
        key: 'fontFamily',
        get label() {
          return trans('elements.tableElement.fontFamilyLabel')
        },
        options: FONT_FAMILIES,
        panelCompact: true,
        type: 'select',
      },
      {
        batchEditable: true,
        key: 'fontSize',
        get label() {
          return trans('elements.tableElement.fontSizeLabel')
        },
        max: 60,
        min: 4,
        numberPresets: FONT_SIZE_PRESETS,
        step: 0.5,
        type: 'number',
        get unit() {
          return trans('elements.tableElement.fontSizeUnit')
        },
      },
      textWrapField,
    ],
    get tab() {
      return trans('elements.tableElement.tableStyleTab')
    },
    get title() {
      return trans('elements.tableElement.textStyleSection')
    },
    workspace: {
      group: 'appearance',
      region: 'table',
    },
  },
  {
    fields: [
      {
        batchEditable: true,
        key: 'color',
        get label() {
          return trans('elements.tableElement.textColorLabel')
        },
        type: 'color',
      },
      {
        advanced: true,
        batchEditable: true,
        key: 'bodyAlign',
        get label() {
          return trans('elements.tableElement.bodyAlignLabel')
        },
        get options() {
          return horizontalAlignOptions()
        },
        type: 'iconChoice',
        value: {
          get(node) {
            return resolveTableBodyStyle(asTableProps(node.props)).align
          },
          set(node, value) {
            return { props: { ...node.props, bodyAlign: value } }
          },
        },
      },
      {
        advanced: true,
        batchEditable: true,
        key: 'bodyVAlign',
        get label() {
          return trans('elements.tableElement.bodyVAlignLabel')
        },
        get options() {
          return verticalAlignOptions()
        },
        type: 'iconChoice',
        value: {
          get(node) {
            return resolveTableBodyStyle(asTableProps(node.props)).vAlign
          },
          set(node, value) {
            return { props: { ...node.props, bodyVAlign: value } }
          },
        },
      },
      {
        advanced: true,
        batchEditable: true,
        key: 'bodyBold',
        get label() {
          return trans('elements.tableElement.bodyBoldLabel')
        },
        type: 'boolean',
      },
      {
        advanced: true,
        batchEditable: true,
        key: 'bodyWrap',
        get label() {
          return trans('elements.tableElement.bodyWrapLabel')
        },
        type: 'boolean',
        value: {
          get(node) {
            return node.props.bodyWrap ?? true
          },
          set(node, value) {
            return { props: { ...node.props, bodyWrap: value } }
          },
        },
      },
    ],
    panel: { secondary: appearancePanelGroup },
    get tab() {
      return trans('elements.tableElement.basicTab')
    },
    get title() {
      return trans('elements.tableElement.bodyStyleSection')
    },
    workspace: { group: 'appearance', region: 'body' },
  },
  {
    advanced: true,
    fields: [
      {
        advanced: true,
        batchEditable: true,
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
    ],
    get tab() {
      return trans('elements.tableElement.tableStyleTab')
    },
    get title() {
      return trans('elements.tableElement.cellStyleSection')
    },
    workspace: { group: 'structure', region: 'body' },
  },
  {
    advanced: true,
    fields: [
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
      return trans('elements.tableElement.basicTab')
    },
    get title() {
      return trans('elements.tableElement.stripedLabel')
    },
    get workspace() {
      return {
        group: 'appearance',
        keywords: [trans('designer.tableWorkspace.stripeKeywords')],
        region: 'body',
      }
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
        get help() {
          return trans('elements.tableElement.fixedRowsHelp')
        },
        key: 'pagination.fixedRows',
        get label() {
          return trans('elements.tableElement.fixedRowsLabel')
        },
        showIf: (props) =>
          props.heightMode === 'auto' && paginationOf(props).crossPage,
        type: 'boolean',
        value: {
          get(node) {
            return paginationOf(node.props).fixedRows
          },
          set(node, value) {
            const pagination = paginationOf(node.props)
            return {
              props: {
                ...node.props,
                pagination: {
                  ...pagination,
                  fixedRows: Boolean(value),
                  rowsPerPage: Math.max(1, pagination.rowsPerPage || 10),
                },
              },
            }
          },
        },
      },
      {
        disabledIf: (props) => !paginationOf(props).fixedRows,
        get help() {
          return trans('elements.tableElement.rowsPerPageHint')
        },
        key: 'pagination.rowsPerPage',
        get label() {
          return trans('elements.tableElement.rowsPerPageLabel')
        },
        max: 500,
        min: 1,
        showIf: (props) =>
          props.heightMode === 'auto' && paginationOf(props).crossPage,
        step: 1,
        type: 'number',
        value: {
          get(node) {
            return Math.max(1, paginationOf(node.props).rowsPerPage || 10)
          },
          set(node, value) {
            const pagination = paginationOf(node.props)
            const rows = Math.trunc(Number(value))
            return {
              props: {
                ...node.props,
                pagination: {
                  ...pagination,
                  rowsPerPage: Number.isFinite(rows)
                    ? Math.min(500, Math.max(1, rows))
                    : 10,
                },
              },
            }
          },
        },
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
          paginationOf(props).fixedRows === true,
        type: 'boolean',
      },
    ],
    get tab() {
      return trans('elements.tableElement.printTab')
    },
    get title() {
      return trans('elements.tableElement.printTab')
    },
    workspace: {
      group: 'print',
      id: 'pagination',
      region: 'table',
    },
  },
  {
    advanced: true,
    fields: [
      {
        key: 'summary.enabled',
        get label() {
          return trans('elements.tableElement.summaryEnabledLabel')
        },
        type: 'boolean',
      },
      {
        controlProps: { tableMode: 'summary' },
        key: 'summary',
        label: '',
        showIf: (props) => summaryOf(props).enabled,
        stacked: true,
        type: 'table',
        value: summaryValue,
      },
    ],
    get tab() {
      return trans('elements.tableElement.summaryTab')
    },
    get title() {
      return trans('elements.tableElement.summaryColumnsLabel')
    },
    workspace: { group: 'structure', id: 'summary', region: 'summary' },
  },
  {
    advanced: true,
    fields: [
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
    ],
    get tab() {
      return trans('elements.tableElement.summaryTab')
    },
    get title() {
      return trans('elements.tableElement.summaryLayoutSection')
    },
    workspace: { group: 'appearance', region: 'summary' },
  },
  {
    advanced: true,
    fields: [
      {
        key: 'summary.style.fontFamily',
        get label() {
          return trans('elements.tableElement.fontFamilyLabel')
        },
        options: FONT_FAMILIES,
        showIf: (props) => summaryOf(props).enabled,
        type: 'select',
      },
      {
        key: 'summary.style.fontSize',
        get label() {
          return trans('elements.tableElement.fontSizeLabel')
        },
        max: 60,
        min: 4,
        numberPresets: FONT_SIZE_PRESETS,
        showIf: (props) => summaryOf(props).enabled,
        step: 0.5,
        type: 'number',
        get unit() {
          return trans('elements.tableElement.fontSizeUnit')
        },
      },
      {
        iconChoiceInheritance: {
          getEffectiveValue(node) {
            return resolveTableBodyStyle(asTableProps(node.props)).align
          },
          get label() {
            return trans('elements.tableElement.followBodyAlignmentOption')
          },
        },
        key: 'summary.style.align',
        get label() {
          return trans('elements.tableElement.headerAlignLabel')
        },
        get options() {
          return horizontalAlignOptions()
        },
        showIf: (props) => summaryOf(props).enabled,
        type: 'iconChoice',
      },
      {
        iconChoiceInheritance: {
          getEffectiveValue(node) {
            return resolveTableBodyStyle(asTableProps(node.props)).vAlign
          },
          get label() {
            return trans('elements.tableElement.followBodyAlignmentOption')
          },
        },
        key: 'summary.style.vAlign',
        get label() {
          return trans('elements.tableElement.headerVAlignLabel')
        },
        get options() {
          return verticalAlignOptions()
        },
        showIf: (props) => summaryOf(props).enabled,
        type: 'iconChoice',
      },
      {
        key: 'summary.style.paddingMm',
        get label() {
          return trans('elements.tableElement.headerPaddingLabel')
        },
        max: 10,
        min: 0,
        showIf: (props) => summaryOf(props).enabled,
        step: 0.5,
        type: 'number',
      },
      {
        key: 'summary.style.wrap',
        get label() {
          return trans('elements.tableElement.headerWrapLabel')
        },

        showIf: (props) => summaryOf(props).enabled,
        type: 'boolean',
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
    ],
    get tab() {
      return trans('elements.tableElement.summaryTab')
    },
    get title() {
      return trans('elements.tableElement.summaryStyleSection')
    },
    workspace: { group: 'appearance', id: 'summary-style', region: 'summary' },
  },
  {
    advanced: true,
    fields: [
      {
        controlProps: { inheritable: true },
        key: 'summary.borders',
        label: '',
        showIf: (props) => summaryOf(props).enabled,
        stacked: true,
        type: 'tableBorders',
      },
    ],
    get tab() {
      return trans('elements.tableElement.summaryTab')
    },
    get title() {
      return trans('elements.tableElement.summaryBordersSection')
    },
    workspace: { group: 'appearance', region: 'summary' },
  },
]

/** 把属性面板字段包装为延续页版本：编辑结果经呈现覆盖登记（无绑定） */
function createContinuationField(field: InspectorField): InspectorField {
  return {
    ...field,
    binding: undefined,
    value: {
      get(node) {
        return readInspectorValue(node, field)
      },
      set(node, value) {
        const patch = field.value
          ? field.value.set(node, value)
          : {
              props: {
                ...node.props,
                ...writePropsPatch(node.props, field.key, value),
              },
            }
        const nextProps = patch.props ?? node.props

        return {
          ...patch,
          props: updateTableContinuationPresentation(
            node.props,
            field.key,
            nextProps,
          ),
        }
      },
    },
  }
}

/** 按画布布局测量最小高度：静态表格包含全部单元格，动态表格保留一行占位。 */
function measureTableDesignHeight(
  node: ElementNode,
  props: TableProps,
): number {
  const preview = node.bindings?.rows
    ? createTablePreviewProps(props)
    : createStaticTableContentPreviewProps(props)
  const { baseHeightMm } = measureTablePreview(preview, node.width)
  return Math.max(1, baseHeightMm)
}

/** showIf 谓词里读取嵌套 props 的类型收窄助手 */
function paginationOf(props: Record<string, unknown>): TablePagination {
  return asTableProps(props).pagination
}

function summaryOf(props: Record<string, unknown>): TableSummary {
  return asTableProps(props).summary
}

/** 可在分页结果中恢复自动高度，不先重复测量整表。 */
function deferTableMeasure(props: TableProps): boolean {
  return (
    props.heightMode === 'auto' &&
    props.pagination.crossPage &&
    !props.overflow.enabled &&
    props.rows.length > 64
  )
}

/** 测量实际内容占用高度；不受设计器的最小定界框限制。 */
function measureTableOutput(node: ElementNode, props: TableProps): number {
  return buildTableLayout(props, {
    elementHeightMm: node.height,
    elementWidthMm: node.width,
  }).heightMm
}

/** 以同一分页口径生成同步输出和可让步预览的页面片段。 */
function* paginateTable(
  {
    constrainToDesignHeight,
    getPage,
    node,
    page,
    props,
    warnings,
  }: ElementPaginateContext,
  incremental = false,
): Generator<void, ElementPaginateChunk[] | null> {
  const tableProps = asTableProps(props)
  const boxHeightMm = tableProps.boxHeightMm ?? node.height
  const placements = new Map<number, { availableHeight: number; y: number }>()
  function getPlacement(chunkIndex: number): {
    availableHeight: number
    y: number
  } {
    const cached = placements.get(chunkIndex)
    if (cached) {
      return cached
    }
    const content = getPageContentRect(getPage?.(chunkIndex) ?? page)
    const y =
      chunkIndex > 0 && tableProps.pagination.positionMode === 'flow'
        ? content.y
        : node.y
    const remainingHeight = content.y + content.height - y
    const heightLimit =
      chunkIndex === 0 || constrainToDesignHeight
        ? Math.min(boxHeightMm, remainingHeight)
        : remainingHeight
    const placement = { availableHeight: Math.max(0, heightLimit), y }
    placements.set(chunkIndex, placement)
    return placement
  }
  if (
    tableProps.columns.some((column) => column.display && !column.rowNumber) &&
    (tableProps.heightMode === 'fixed' || !tableProps.pagination.crossPage)
  ) {
    const available = getPlacement(0).availableHeight
    if (tableProps.heightMode === 'fixed') {
      return [{ height: Math.min(node.height, available), props }]
    }
    const reserved =
      resolveHeaderHeightMm(tableProps) +
      (tableProps.summary.enabled ? resolveSummaryHeightMm(tableProps) : 0) +
      resolveTableBorderHeightMm(tableProps)
    const limited = {
      ...tableProps,
      mediaRowLimitMm: Math.max(0, available - reserved),
    }
    return [
      {
        height: Math.min(available, measureTableOutput(node, limited)),
        props: { ...props, mediaRowLimitMm: limited.mediaRowLimitMm },
      },
    ]
  }
  const chunks = yield* splitTableChunkSteps(
    tableProps,
    getPlacement(0).availableHeight,
    undefined,
    (index) => getPlacement(index).availableHeight,
    node.width,
    (message) => warnings.add(message),
    incremental,
  )
  if (!chunks || chunks.length === 0) {
    if (incremental && deferTableMeasure(tableProps)) {
      return [{ height: measureTableOutput(node, tableProps), props }]
    }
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
        blankCells: chunk.blankCells,
        headerVisible: chunk.showHeader,
        mediaRowLimitMm: chunk.mediaRowLimitMm,
        resolvedMerges: sliceTableMerges(
          merges,
          chunk.startRow,
          chunk.rows.length,
        ),
        rowOffset: (tableProps.rowOffset ?? 0) + chunk.startRow,
        rows: chunkRows,
        sourceRows: undefined,
        summary: withSummaryValues(
          { ...tableProps.summary, enabled: chunk.showSummary },
          summaryValues ?? [],
        ),
      },
      y: getPlacement(index).y,
    }
  })
  return results
}

/**
 * 表格元素定义（type `table`）：行绑定 → 列字段的数据表格，支持多行表头、
 * 手动 / 字段值合并、序号列（rowNumber）、汇总行、斑马纹与三级样式继承；
 * 实现结构化绑定（resolveBindings）、打印跨页（paginate）、溢出承接（overflow）
 * 与内容自适应尺寸（measureSize）。
 */
export const tableElement = defineElement({
  canResetAutoSize: (node) => node.props.heightMode === 'auto',
  createProps: () => {
    return normalizeTableProps({
      background: '#ffffff',
      color: '#222222',
      columns: [
        {
          title: trans('elements.tableElement.defaultNameColumn'),
          width: 2,
        },
        {
          align: 'center',
          title: trans('elements.tableElement.defaultQuantityColumn'),
          width: 1,
        },
        {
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
  deferPreviewMeasure(node) {
    return deferTableMeasure(asTableProps(node.props))
  },
  getMinSize({ node, props }) {
    const tableProps = asTableProps(props)
    return {
      height: measureTableDesignHeight(node, tableProps),
      width: (tableProps.borders?.outer?.width ?? 0.2) * 2,
    }
  },
  getResources({ node, props }) {
    const tableProps = asTableProps(props)
    const layout = buildTableGrid(tableProps, {
      elementHeightMm: node.height,
      elementWidthMm: node.width,
    })
    return {
      fonts: layout.rows
        .flatMap((row) => row.cells)
        .map((cell) => {
          const style = resolveTableCellStyle(tableProps, cell)
          return {
            family: style.fontFamily,
            text: cell.text,
            weight: style.bold ? '700' : '400',
          }
        }),
    }
  },
  icon: 'table',
  get inspectorSections() {
    const tabs = [
      'settingsBasicTab',
      'columnsTab',
      'tableStyleTab',
      'basicTab',
      'headerTab',
      'summaryTab',
      'printTab',
    ].map((key) => trans(`elements.tableElement.${key}`))
    return [...inspectorSections].sort(
      (left, right) =>
        tabs.indexOf(left.tab ?? '') - tabs.indexOf(right.tab ?? ''),
    )
  },
  get label() {
    return trans('elements.tableElement.tableSection')
  },
  /** 设计和画布约束定界框的最小高度；自动高度输出按实际内容测量。 */
  measureSize({ mode, node, props }) {
    const tableProps = asTableProps(props)
    if (mode === 'design' || mode === 'preview') {
      return {
        height: Math.max(
          node.height,
          measureTableDesignHeight(node, tableProps),
        ),
      }
    }
    if (tableProps.heightMode !== 'auto') {
      return {}
    }
    return { height: measureTableOutput(node, tableProps) }
  },
  normalizeProps: (props) => normalizeTableProps(props),
  order: 80,
  overflow: resolveTableOverflow,
  pageExtensions: {
    rebind(node, _purpose, templateId, elementId) {
      node.props.overflow = {
        ...asTableProps(node.props).overflow,
        elementId,
        templateId,
      }
    },
    reconcile: reconcileTableContinuation,
    references(node) {
      const settings = asTableProps(node.props).overflow
      return settings.templateId
        ? [
            {
              elementId: settings.elementId,
              purpose: 'overflow',
              templateId: settings.templateId,
            },
          ]
        : []
    },
    resolveTarget: resolveTableContinuation,
    targetInspectorFields: () => {
      const fields = inspectorSections.flatMap((section) => section.fields)
      const presentationFields = fields
        .filter(
          (field) =>
            field.key !== 'headerVisible' &&
            CONTINUATION_PRESENTATION_KEYS.has(field.key),
        )
        .map(createContinuationField)

      return [
        ...presentationFields,
        createContinuationField({
          key: 'headerVisible',
          get label() {
            return trans('elements.tableElement.showHeaderLabel')
          },
          type: 'boolean',
        }),
        {
          controlProps: { tableMode: 'layout' },
          key: 'columns',
          get label() {
            return trans('elements.tableElement.columnsLabel')
          },
          stacked: true,
          type: 'table',
          value: tableValue,
        },
      ]
    },
  },
  /** 打印跨页：按可用页高切块，块 0 留原页、其余块由文档展开生成延续页 */
  paginate(context) {
    return drainRenderSteps(paginateTable(context))
  },
  paginatePreview(context) {
    return paginateTable(context, true)
  },
  /** 结构化绑定：展开 rows 行绑定并按列 bind 逐行求值，序号列自动生成行号 */
  resolveBindings({ context, node, warnings }) {
    const tableProps = asTableProps(node.props)
    const props = {
      ...tableProps,
      boxHeightMm: tableProps.boxHeightMm ?? node.height,
    } as unknown as Record<string, unknown>
    delete props.staticBody
    const rowsBinding = node.bindings?.rows
    const rowOffset = tableProps.rowOffset ?? 0
    if (!rowsBinding) {
      if (!tableProps.columns.some((column) => column.rowNumber)) {
        return { props }
      }
      const rows = tableProps.rows.map((row, index) => {
        return tableProps.columns.map((column, columnIndex) => {
          return column.rowNumber
            ? String(rowOffset + index + 1)
            : (row[columnIndex] ?? '')
        })
      })
      return { props: { ...props, rows } }
    }
    const skipKeys = new Set(['mergeRules', 'rows', 'sourceRows'])
    const collection = resolvePath(context, rowsBinding)
    if (!Array.isArray(collection)) {
      warnings.add(
        trans('elements.tableElement.rowsBindingFailed', {
          bindingPath: rowsBinding,
        }),
      )
      return { props: { ...props, rows: [], sourceRows: [] }, skipKeys }
    }
    const rows = collection.map((item, index) => {
      const child = createChildContext(context, {
        collectionPath: rowsBinding,
        index,
        item,
      })
      return tableProps.columns.map((column) => {
        if (column.rowNumber) {
          return String(rowOffset + index + 1)
        }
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
      !asTableProps(props).overflow.enabled &&
      rows.length > 0 &&
      resolveTableNaturalHeightMm(tableProps, rows.length, false) >
        node.height + 0.5
    ) {
      warnings.add(trans('elements.tableElement.fixedHeightWarning'))
    }
    return { props: { ...props, rows, sourceRows: collection }, skipKeys }
  },
  resolvePreviewProps({ node, props }) {
    const tableProps = asTableProps(props)
    if (!node.bindings?.rows) {
      return { ...createStaticTableContentPreviewProps(tableProps) }
    }
    return {
      ...createTablePreviewProps(tableProps),
      heightMode: tableProps.heightMode,
    }
  },
  settingsDialog: {
    get basicTab() {
      return trans('elements.tableElement.settingsBasicTab')
    },
    get groups() {
      return [
        {
          icon: 'grid',
          id: 'basic',
          label: trans('designer.tableWorkspace.basic'),
        },
        {
          icon: 'table',
          id: 'structure',
          label: trans('designer.tableWorkspace.structure'),
        },
        {
          icon: 'palette',
          id: 'appearance',
          label: trans('designer.tableWorkspace.appearance'),
        },
        {
          icon: 'printer',
          id: 'print',
          label: trans('elements.tableElement.printTab'),
        },
      ]
    },
    layout: 'workspace',
    preview(ctx, mode) {
      return renderTableHtml(asTableProps(ctx.props), {
        elementHeightMm: ctx.node.height,
        elementWidthMm: ctx.node.width,
        onWarning: ctx.onWarning,
        settingsPreview: mode,
      })
    },
    reset(node, defaults) {
      const current = asTableProps(node.props)
      const base = asTableProps(defaults)
      return {
        opacity: 1,
        props: {
          ...defaults,
          cellOverrides: current.cellOverrides,
          columns: current.columns,
          mergeRules: current.mergeRules,
          merges: current.merges,
          overflow: current.overflow,
          rows: current.rows,
          staticBody: current.staticBody,
          summary: { ...base.summary, columns: current.summary.columns },
        },
        rotation: 0,
      }
    },
    sections(sections) {
      const cards = sections.map((section) => {
        return {
          ...section,
          fields: section.fields.map((field) => {
            if (field.key === 'background') {
              return { ...field, stacked: true }
            }
            if (field.key === 'borders') {
              return {
                ...field,
                controlProps: { ...field.controlProps, presets: true },
                label: '',
                presentation: undefined,
              }
            }
            if (field.controlProps?.tableMode === 'structure') {
              return {
                ...field,
                controlProps: {
                  ...field.controlProps,
                  quickRatio: true,
                  showHeaderSwitch: false,
                  showSource: false,
                },
              }
            }
            return field
          }),
        }
      })
      const displayFields = cards
        .flatMap((section) => section.fields)
        .filter((field) => {
          return (
            field.key === 'headerVisible' || field.key === 'summary.enabled'
          )
        })
        .map((field) => {
          return {
            ...field,
            label: trans(
              field.key === 'headerVisible'
                ? 'designer.tableWorkspace.header'
                : 'designer.tableWorkspace.summaryRow',
            ),
            showIf: undefined,
          }
        })
      for (const card of cards) {
        card.fields = card.fields.filter(
          (field) => !displayFields.some((entry) => entry.key === field.key),
        )
      }
      const columns = cards.find((card) => card.workspace?.id === 'columns')
      if (columns?.workspace) {
        columns.fields.push(...displayFields)
        columns.workspace = {
          ...columns.workspace,
          headerFields: displayFields.map((field) => field.key),
        }
      }
      const pagination = cards.find(
        (card) => card.workspace?.id === 'pagination',
      )
      if (pagination) {
        pagination.hint = () => trans('designer.tableWorkspace.keepRows')
      }
      const size = cards.find((card) => card.workspace?.id === 'size')
      const padding = cards.find((card) =>
        card.fields.some((field) => field.key === 'padding'),
      )
      const headerHeight = cards.find(
        (card) => card.workspace?.id === 'header-height',
      )
      if (size) {
        size.title = trans('designer.tableWorkspace.size')
        for (const section of [padding, headerHeight]) {
          if (section) {
            size.fields.push(...section.fields)
            section.fields = []
          }
        }
      }
      return [
        {
          fields: [
            {
              controlProps: { tableMode: 'source' },
              key: 'rows',
              label: '',
              stacked: true,
              type: 'table',
              value: tableValue,
            },
          ],
          title: trans('designer.elementWorkspace.info'),
          workspace: {
            group: 'basic',
            id: 'info',
            keywords: [
              trans('designer.elementDialog.nameLabel'),
              trans('designer.fieldTable.dataSourceLabel'),
            ],
            region: 'table',
          },
        },
        ...(size ? [size] : []),
        ...cards
          .filter((card) => card !== size)
          .sort((left, right) => {
            const priority = (section: InspectorSection) =>
              section.fields.some(
                (field) =>
                  field.key === 'borders' ||
                  field.key === 'pagination.crossPage',
              )
                ? 0
                : 1
            return priority(left) - priority(right)
          }),
      ]
    },
  },
  shortcut: 'g',
  snapResizeHeight({ height, node, page, threshold, width }) {
    const tableProps = asTableProps(node.props)
    if (!node.bindings?.rows || !tableShowsCapacity(tableProps)) {
      return undefined
    }
    const availableHeightMm = getTableRemainingPageHeight(page, node.y)
    const metrics = measureTablePreview(
      createTablePreviewProps(tableProps),
      width,
    )
    const { baseHeightMm, rowHeightMm } = metrics
    const capacity = resolveTablePreviewCapacity(
      metrics,
      Math.floor(availableHeightMm * 100) / 100,
      tableProps.pagination.rowsPerPage,
    )
    const rows = Math.min(
      capacity,
      Math.max(1, 1 + Math.round((height - baseHeightMm) / rowHeightMm)),
    )
    const target =
      Math.ceil((baseHeightMm + (rows - 1) * rowHeightMm) * 100) / 100
    if (target > availableHeightMm || Math.abs(target - height) > threshold) {
      return undefined
    }
    return target
  },
  toHtml(ctx) {
    const props = asTableProps(ctx.props)
    // 样式必须经共享 styleToString 序列化：fontFamily 含双引号，未经转义
    // 会提前终止 style 属性（renderTableHtml 内部统一处理）
    return renderTableHtml(props, {
      elementHeightMm: ctx.node.height,
      elementWidthMm: ctx.node.width,
      onWarning: ctx.onWarning,
    })
  },
  toolOptions: [
    'fontSize',
    'color',
    'headerVisible',
    'headerBackground',
    'stripe',
  ],
  async toPdf(ctx) {
    await renderTablePdf(ctx, asTableProps(ctx.props))
  },
  type: 'table',
})
