import type { Ref } from 'vue'

import { computed, onBeforeUnmount, ref, watch } from 'vue'

import type { TableCellMerge } from '../../../elements/table/table-style'

import { startPointerDrag } from '../../../core/pointer-drag'
import { tableCellSelection } from '../../../elements/table/table-structure'

export function useTableSelection(options: {
  cellSelector: string
  columnCount: Ref<number>
  getCell: (element: HTMLElement) => { col: number; row: number }
  merges: Ref<TableCellMerge[]>
  onColumnSelect?: (index: number) => void
  rootSelector: string
  rowCount: Ref<number>
  tag: string
}) {
  const start = ref<null | { col: number; row: number }>(null)
  const end = ref<null | { col: number; row: number }>(null)
  let stopDrag: (() => void) | undefined
  const selection = computed(() => {
    if (
      !start.value ||
      !end.value ||
      end.value.row >= options.rowCount.value ||
      end.value.col >= options.columnCount.value
    ) {
      return null
    }
    return tableCellSelection(start.value, end.value, options.merges.value)
  })

  function clear(): void {
    stopDrag?.()
    stopDrag = undefined
    start.value = null
    end.value = null
  }

  function select(row: number, col: number, extend = false): void {
    options.onColumnSelect?.(col)
    if (!extend || !start.value) {
      start.value = { col, row }
    }
    end.value = { col, row }
  }

  function contains(row: number, col: number): boolean {
    const current = selection.value
    return (
      current !== null &&
      row >= current.row &&
      row < current.row + current.rowspan &&
      col >= current.col &&
      col < current.col + current.colspan
    )
  }

  function focus(row: number, col: number): void {
    if (!contains(row, col)) {
      select(row, col)
    }
  }

  function begin(event: PointerEvent, row: number, col: number): void {
    if (event.button !== 0) {
      return
    }
    stopDrag?.()
    select(row, col, event.shiftKey)
    const target = event.currentTarget as HTMLElement
    stopDrag = startPointerDrag({
      captureAfterThreshold: true,
      onMove(session) {
        const element = document.elementFromPoint(
          session.lastPoint.x,
          session.lastPoint.y,
        )
        const cell = element?.closest<HTMLElement>(options.cellSelector)
        if (cell && target.closest(options.rootSelector)?.contains(cell)) {
          const position = options.getCell(cell)
          select(position.row, position.col, true)
        }
      },
      pointerId: event.pointerId,
      startPoint: { x: event.clientX, y: event.clientY },
      tag: options.tag,
      target,
      threshold: 4,
    })
  }

  watch(options.columnCount, clear)
  watch(options.rowCount, clear)
  onBeforeUnmount(clear)

  return { begin, clear, contains, end, focus, select, selection }
}
