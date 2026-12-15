import type { Ref } from 'vue'

import { isEqual } from 'es-toolkit'
import { computed, watch } from 'vue'

import type {
  TableCellMerge,
  TableCellOverride,
  TableProps,
} from '../../../elements/table/table-style'

import { resolveTableCellAppearance } from '../../../elements/table/table-cell-style'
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
  const styleCells = computed(() => {
    const range = localRange.value
    if (!bodyEditable.value || region.value !== 'body' || !range) {
      return []
    }
    const cells: { col: number; row: number }[] = []
    for (let row = range.row; row < range.row + range.rowspan; row++) {
      for (let col = range.col; col < range.col + range.colspan; col++) {
        if (!bodyMap.value.covered.has(mergeKey(row, col))) {
          cells.push({ col, row })
        }
      }
    }
    return cells
  })
  const hasCellStyleOverride = computed(() => {
    return styleCells.value.some(({ col, row }) =>
      Boolean(cellOverride(row, col)),
    )
  })
  const selectionAppearance = computed(() => {
    const [first, ...rest] = styleCells.value
    if (!first) {
      return {}
    }
    const common: TableCellOverride = cellAppearance(first.row, first.col)
    for (const { col, row } of rest) {
      const style = cellAppearance(row, col)
      for (const key of Object.keys(common) as (keyof TableCellOverride)[]) {
        if (!isEqual(style[key], common[key])) {
          delete common[key]
        }
      }
    }
    return common
  })

  function cellOverride(
    row: number,
    col: number,
  ): TableCellOverride | undefined {
    return table.value.cellOverrides?.[mergeKey(row, col)]
  }

  function cellAppearance(
    row: number,
    col: number,
  ): Required<TableCellOverride> {
    return resolveTableCellAppearance(table.value, {
      column: table.value.columns[col],
      kind: 'body',
      override: cellOverride(row, col),
      sourceRowIndex: row,
    })
  }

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

  /** 先检查整个矩阵再写入，一次提交；仅在尾部扩展数据行，不移动合并锚点。 */
  function pasteBodyBlock(
    top: number,
    left: number,
    values: string[][],
  ): boolean {
    if (
      !bodyEditable.value ||
      !values.length ||
      top < 0 ||
      left < 0 ||
      values.some((line, dy) =>
        line.some((_, dx) => {
          const col = left + dx,
            key = mergeKey(top + dy, col)
          return (
            col >= columnCount.value ||
            bodyMap.value.covered.has(key) ||
            bodyMap.value.spans.has(key)
          )
        }),
      )
    ) {
      return false
    }
    const rows = bodyRows.value.slice()
    values.forEach((line, i) => {
      const target =
        rows[top + i]?.slice() ?? Array<string>(columnCount.value).fill('')
      line.forEach((v, j) => {
        target[left + j] = v
      })
      rows[top + i] = target
    })
    write({ rows })
    commit()
    return true
  }

  /** 按属性更新选区内的可见数据单元格；省略补丁时清除这些单元格的覆盖。 */
  function setSelectionStyle(patch?: TableCellOverride): void {
    if (!styleCells.value.length) {
      return
    }
    const cellOverrides = { ...table.value.cellOverrides }
    for (const { col, row } of styleCells.value) {
      const key = mergeKey(row, col)
      if (patch) {
        cellOverrides[key] = { ...cellOverrides[key], ...patch }
      } else {
        delete cellOverrides[key]
      }
    }
    write({ cellOverrides })
    commit()
  }

  watch(
    [bodyEditable, headerCount, () => bodyRows.value.length],
    selectionState.clear,
  )

  return {
    ...selectionState,
    bodyMap,
    bodyRows,
    canMerge,
    canSplit,
    columnCount,
    hasCellStyleOverride,
    headerCount,
    headerMap,
    headerRows,
    localRange,
    mergeSelection,
    pasteBodyBlock,
    region,
    rowCount,
    selectionAppearance,
    setBodyText,
    setSelectionStyle,
    span,
    splitSelection,
    styleCells,
  }
}
