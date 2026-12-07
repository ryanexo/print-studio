import type { Ref } from 'vue'

import { computed, watch } from 'vue'

import type {
  TableCellMerge,
  TableCellOverride,
  TableProps,
} from '../../../elements/table/table-style'

import { computeMergeMap, mergeKey } from '../../../elements/table/table-layout'
import { tableHeaderRows } from '../../../elements/table/table-structure'
import { useTableSelection } from './use-table-selection'

type GridRegion = 'body' | 'header'

/** 在统一网格坐标中管理选区，写入时换算回表头或表体的局部行号。 */
export function useTableGrid(options: {
  bodyEditable: Ref<boolean>
  commit: () => void
  onColumnSelect: (index: number) => void
  table: Ref<TableProps>
  write: (patch: Record<string, unknown>) => void
}) {
  const { bodyEditable, commit, table, write } = options
  const headerRows = computed(() => {
    return table.value.headerVisible === false
      ? []
      : tableHeaderRows(table.value)
  })
  const bodyRows = computed(() => (bodyEditable.value ? table.value.rows : []))
  const headerCount = computed(() => headerRows.value.length)
  const rowCount = computed(() => headerCount.value + bodyRows.value.length)
  const columnCount = computed(() => table.value.columns.length)
  const headerMerges = computed(() =>
    headerCount.value ? (table.value.headerMerges ?? []) : [],
  )
  const bodyMerges = computed(() =>
    bodyEditable.value ? (table.value.merges ?? []) : [],
  )
  const merges = computed(() => [
    ...headerMerges.value,
    ...bodyMerges.value.map((merge) => {
      return { ...merge, row: merge.row + headerCount.value }
    }),
  ])
  const columns = computed(() =>
    table.value.columns.map((column) => {
      return { ...column, mergeSame: false }
    }),
  )
  const headerMap = computed(() =>
    computeMergeMap(columns.value, headerRows.value, headerMerges.value),
  )
  const bodyMap = computed(() =>
    computeMergeMap(columns.value, bodyRows.value, bodyMerges.value),
  )
  const selectionState = useTableSelection({
    cellSelector: '[data-grid-row]',
    columnCount,
    getCell(element) {
      return {
        col: Number(element.dataset.gridCol),
        row: Number(element.dataset.gridRow),
      }
    },
    merges,
    onColumnSelect: options.onColumnSelect,
    rootSelector: '[data-table-edit-grid]',
    rowCount,
    tag: 'table-grid-selection',
  })
  const { selection } = selectionState
  const region = computed<GridRegion | undefined>(() => {
    const range = selection.value
    if (!range) {
      if (bodyEditable.value) {
        return 'body'
      }
      return headerCount.value ? 'header' : undefined
    }
    if (range.row >= headerCount.value) {
      return 'body'
    }
    return range.row + range.rowspan <= headerCount.value ? 'header' : undefined
  })
  const localRange = computed(() => {
    const range = selection.value
    if (!range || !region.value) {
      return null
    }
    return {
      ...range,
      row: region.value === 'body' ? range.row - headerCount.value : range.row,
    }
  })
  const regionMerges = computed(() =>
    region.value === 'header' ? headerMerges.value : bodyMerges.value,
  )
  const canMerge = computed(() => {
    const range = localRange.value
    return Boolean(
      range &&
      (range.colspan > 1 || range.rowspan > 1) &&
      !regionMerges.value.some((merge) => {
        return (
          merge.row === range.row &&
          merge.col === range.col &&
          merge.rowspan === range.rowspan &&
          merge.colspan === range.colspan
        )
      }),
    )
  })
  const canSplit = computed(() => regionMerges.value.some(isMergeSelected))
  const styleCell = computed(() => {
    const range = localRange.value
    if (!bodyEditable.value || region.value !== 'body' || !range) {
      return undefined
    }
    const merged = span('body', range.row, range.col)
    if (
      range.colspan !== (merged?.colspan ?? 1) ||
      range.rowspan !== (merged?.rowspan ?? 1)
    ) {
      return undefined
    }
    return { col: range.col, row: range.row }
  })
  const cellStyle = computed(() => {
    const cell = styleCell.value
    return cell && table.value.cellOverrides?.[mergeKey(cell.row, cell.col)]
  })

  function isMergeSelected(merge: TableCellMerge): boolean {
    const range = localRange.value
    return Boolean(
      range &&
      merge.row >= range.row &&
      merge.col >= range.col &&
      merge.row < range.row + range.rowspan &&
      merge.col < range.col + range.colspan,
    )
  }

  function writeMerges(next: TableCellMerge[]): void {
    write(region.value === 'header' ? { headerMerges: next } : { merges: next })
    commit()
  }

  function mergeSelection(): void {
    const range = localRange.value
    if (range && canMerge.value) {
      writeMerges([
        ...regionMerges.value.filter((merge) => !isMergeSelected(merge)),
        range,
      ])
    }
  }

  function splitSelection(): void {
    if (canSplit.value) {
      writeMerges(regionMerges.value.filter((merge) => !isMergeSelected(merge)))
    }
  }

  function span(area: GridRegion, row: number, col: number) {
    const map = area === 'header' ? headerMap.value : bodyMap.value
    return map.spans.get(mergeKey(row, col))
  }

  function setBodyText(row: number, col: number, text: string): void {
    if (
      !bodyEditable.value ||
      !bodyRows.value[row] ||
      bodyRows.value[row][col] === text
    ) {
      return
    }
    const rows = [...bodyRows.value]
    rows[row] = [...rows[row]]
    rows[row][col] = text
    write({ rows })
    commit()
  }

  function setCellStyle(
    cell: Pick<TableCellMerge, 'col' | 'row'>,
    style: TableCellOverride | undefined,
  ): void {
    if (
      !bodyEditable.value ||
      !bodyRows.value[cell.row] ||
      !columns.value[cell.col]
    ) {
      return
    }
    const key = mergeKey(cell.row, cell.col)
    const cellOverrides = { ...table.value.cellOverrides }
    if (style) {
      cellOverrides[key] = style
    } else {
      delete cellOverrides[key]
    }
    write({ cellOverrides })
    commit()
  }

  function addBodyRow(): void {
    if (bodyEditable.value && columnCount.value) {
      write({ rows: [...bodyRows.value, columns.value.map(() => '')] })
      commit()
    }
  }

  function removeBodyRow(row: number): void {
    if (!bodyEditable.value || !bodyRows.value[row]) {
      return
    }
    const merges = bodyMerges.value
      .flatMap((merge) => {
        if (merge.row === row) {
          return []
        }
        if (merge.row > row) {
          return [{ ...merge, row: merge.row - 1 }]
        }
        if (merge.row + merge.rowspan > row) {
          return [{ ...merge, rowspan: merge.rowspan - 1 }]
        }
        return [merge]
      })
      .filter((merge) => merge.colspan > 1 || merge.rowspan > 1)
    const cellOverrides = Object.fromEntries(
      Object.entries(table.value.cellOverrides ?? {}).flatMap(
        ([key, override]) => {
          const [rowIndex, col] = key.split(':').map(Number)
          if (rowIndex === row) {
            return []
          }
          return [
            [mergeKey(rowIndex > row ? rowIndex - 1 : rowIndex, col), override],
          ]
        },
      ),
    )
    write({
      cellOverrides,
      merges,
      rows: bodyRows.value.filter((_, index) => index !== row),
    })
    commit()
  }

  watch(
    [bodyEditable, headerCount, () => bodyRows.value.length],
    selectionState.clear,
  )

  return {
    ...selectionState,
    addBodyRow,
    bodyMap,
    bodyRows,
    canMerge,
    canSplit,
    cellStyle,
    columnCount,
    headerCount,
    headerMap,
    headerRows,
    localRange,
    mergeSelection,
    region,
    removeBodyRow,
    rowCount,
    setBodyText,
    setCellStyle,
    span,
    splitSelection,
    styleCell,
  }
}
