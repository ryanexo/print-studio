import type {
  ElementOverflowContext,
  ElementOverflowResult,
} from '../../core/element-registry'
import type { TableCellOverride, TableProps } from './table-style'

import { DesignerException } from '../../core/errors'
import { getPageContentRect } from '../../core/page-layout'
import { trans } from '../../locales/runtime'
import { resolveTableBodyStyle } from './table-cell-style'
import { buildTableLayout, resolveSummaryValues } from './table-layout'
import { resolveTableMerges, sliceTableMerges } from './table-merges'
import {
  normalizeTableProps,
  resolveTableNaturalHeightMm,
  withSummaryValues,
} from './table-style'

function overflowMessageKey(props: TableProps): string {
  const row =
    props.overflow.scope === 'remaining' ? props.overflow.threshold : 0
  return `${row + (props.rowOffset ?? 0)}:0`
}

/** 解析溢出提示行继承的对齐，包括首列样式以及保留明细时目标格的覆盖。 */
export function resolveOverflowMessageAlignment(props: TableProps): {
  align: NonNullable<TableCellOverride['align']>
  vAlign: NonNullable<TableCellOverride['vAlign']>
} {
  const base = resolveTableBodyStyle(props, props.columns[0])
  const override =
    props.overflow.scope === 'remaining'
      ? props.cellOverrides?.[overflowMessageKey(props)]
      : undefined
  return {
    align: override?.align ?? base.align,
    vAlign: override?.vAlign ?? base.vAlign,
  }
}

function resolveOverflowCellOverrides(
  props: TableProps,
): Record<string, TableCellOverride> {
  const settings = props.overflow
  const cellOverrides: Record<string, TableCellOverride> =
    settings.scope === 'remaining' ? { ...props.cellOverrides } : {}
  const messageKey = overflowMessageKey(props)
  if (settings.messageAlign || settings.messageVAlign) {
    cellOverrides[messageKey] = {
      ...cellOverrides[messageKey],
      align: settings.messageAlign || cellOverrides[messageKey]?.align,
      vAlign: settings.messageVAlign || cellOverrides[messageKey]?.vAlign,
    }
  }

  return cellOverrides
}

/**
 * 溢出承接（ElementDefinition.overflow 钩子）：数据行数超过阈值时，
 * 把本页表格替换为「保留行（按 scope）+ 合并整行的提示行」，
 * 并返回延续请求，由指定模板页上的承接表格输出剩余行。
 * 未启用承接或行数未超阈值时返回 null。
 */
export function resolveTableOverflow({
  node,
  page,
  warnings,
}: ElementOverflowContext): ElementOverflowResult | null {
  const props = normalizeTableProps(node.props) as unknown as TableProps
  const settings = props.overflow
  if (!settings.enabled) {
    return null
  }
  const content = getPageContentRect(page)
  const available = content.y + content.height - node.y
  const retainedCount = Math.min(props.rows.length, settings.threshold)
  const naturalHeight = props.columns.some((column) => column.display)
    ? buildTableLayout(
        {
          ...props,
          heightMode: 'auto',
          rows: props.rows.slice(0, retainedCount),
        },
        { elementHeightMm: node.height, elementWidthMm: node.width },
      ).heightMm
    : resolveTableNaturalHeightMm(props, retainedCount)
  if (naturalHeight > available) {
    warnings.add(trans('elements.tableElement.overflowCapacityWarning'))
  }
  if (props.rows.length <= settings.threshold) {
    return null
  }
  const offset = settings.scope === 'remaining' ? settings.threshold : 0
  const summary = withSummaryValues(
    props.summary,
    resolveSummaryValues(props, props.rows),
  )
  const homeRows =
    settings.scope === 'remaining'
      ? props.rows.slice(0, settings.threshold)
      : []
  const boxHeightMm = props.boxHeightMm ?? node.height
  const cellOverrides = resolveOverflowCellOverrides(props)
  const replacement = {
    ...props,
    cellOverrides,
    heightFill: {
      bodyRow: homeRows.length,
      message: true,
      minHeightMm: boxHeightMm,
    },
    heightMode: 'auto' as const,
    mergeRules: [],
    merges: [
      ...sliceTableMerges(resolveTableMerges(props), 0, homeRows.length),
      {
        col: 0,
        colspan: props.columns.length,
        row: homeRows.length,
        rowspan: 1,
      },
    ],
    overflow: { ...settings, enabled: false },
    pagination: { ...props.pagination, crossPage: false, fillEmptyRows: false },
    resolvedMerges: undefined,
    rows: [
      ...homeRows,
      props.columns.map((_column, index) =>
        index === 0 ? settings.message : '',
      ),
    ],
    sourceRows: undefined,
    summary,
  }
  const height = buildTableLayout(replacement, {
    elementHeightMm: node.height,
    elementWidthMm: node.width,
  }).heightMm
  if (height > Math.min(available, boxHeightMm) + 0.001) {
    warnings.add(trans('elements.tableElement.overflowCapacityWarning'))
  }
  return {
    continuation: {
      elementId: settings.elementId,
      prepare(target) {
        if (target.type !== node.type) {
          throw new DesignerException(trans('core.overflow.invalidTarget'), {
            code: 'overflow.invalid-target',
          })
        }
        const layout = normalizeTableProps(
          target.props,
        ) as unknown as TableProps
        const merges = resolveTableMerges(props)
        const rows = props.rows.slice(offset).map((row) => [...row])
        for (const merge of merges) {
          if (
            merge.row < offset &&
            merge.row + merge.rowspan > offset &&
            rows.length > 0
          ) {
            rows[0][merge.col] = props.rows[merge.row]?.[merge.col] ?? ''
          }
        }
        return {
          ...target,
          bindings: undefined,
          props: {
            ...layout,
            cellOverrides: props.cellOverrides,
            columns: props.columns.map((column, index) => {
              return {
                ...column,
                width: layout.columns[index]?.width ?? column.width,
                widthMode: layout.columns[index]?.widthMode ?? column.widthMode,
              }
            }),
            headerMerges: props.headerMerges,
            headerRows: props.headerRows,
            heightFill: undefined,
            heightMode: 'auto',
            mergeRules: [],
            merges: sliceTableMerges(merges, offset, rows.length),
            overflow: { ...settings, enabled: false },
            pagination: { ...layout.pagination, crossPage: true },
            resolvedMerges: undefined,
            rowOffset: offset,
            rows,
            sourceRows: undefined,
            summary: { ...layout.summary, columns: props.summary.columns },
          },
        }
      },
      templateId: settings.templateId,
    },
    node: { ...node, height, props: replacement },
  }
}
