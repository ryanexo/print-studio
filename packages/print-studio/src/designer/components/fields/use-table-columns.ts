import { ref } from 'vue'

import type { TableColumn, TableProps } from '../../../elements/table/table-style'

import { reindexTableColumns } from '../../../elements/table/table-structure'

interface TableColumnEditingOptions {
  createColumn: (number: number) => TableColumn
  getProps: () => TableProps
  onBlocked: () => void
  write: (value: TableProps) => void
}

export function useTableColumns(options: TableColumnEditingOptions) {
  const dragColumnIndex = ref<null | number>(null)
  const dragOverColumnIndex = ref<null | number>(null)

  function applyOrder(order: number[], insertedColumn?: TableColumn): boolean {
    const result = reindexTableColumns(
      options.getProps(),
      order,
      insertedColumn,
    )
    if (!result) {
      options.onBlocked()
      return false
    }
    options.write(result)
    return true
  }

  function addColumn(): boolean {
    const order = columnOrder()
    order.push(-1)
    return applyOrder(order, options.createColumn(order.length))
  }

  function removeColumn(index: number): boolean {
    return applyOrder(columnOrder().filter((entry) => entry !== index))
  }

  function moveColumn(from: number, to: number): boolean {
    const order = columnOrder()
    if (
      from === to ||
      from < 0 ||
      to < 0 ||
      from >= order.length ||
      to >= order.length
    ) {
      return false
    }
    const [moved] = order.splice(from, 1)
    order.splice(to, 0, moved)
    return applyOrder(order)
  }

  function columnOrder(): number[] {
    return options.getProps().columns.map((_, index) => index)
  }

  function onColumnDragStart(index: number): void {
    dragColumnIndex.value = index
  }

  function onColumnDragOver(event: DragEvent, index: number): void {
    event.preventDefault()
    dragOverColumnIndex.value = index
  }

  function onColumnDrop(index: number): void {
    if (dragColumnIndex.value !== null) {
      moveColumn(dragColumnIndex.value, index)
    }
    onColumnDragEnd()
  }

  function onColumnDragEnd(): void {
    dragColumnIndex.value = null
    dragOverColumnIndex.value = null
  }

  return {
    addColumn,
    dragColumnIndex,
    dragOverColumnIndex,
    moveColumn,
    onColumnDragEnd,
    onColumnDragOver,
    onColumnDragStart,
    onColumnDrop,
    removeColumn,
  }
}
