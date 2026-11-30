import type { TableLayoutCell } from './table-layout'

import { describeError } from '../../core/errors'
import { trans } from '../../locales/runtime'

export function tableCellKey(cell: TableLayoutCell): string {
  let row = cell.row
  if (cell.kind === 'body') {
    row = cell.sourceRowIndex
  } else if (cell.kind === 'summary') {
    row = 0
  }
  return `${cell.kind}:${row}:${cell.col}`
}

export function reportTableCellFailure(
  cell: TableLayoutCell,
  error: unknown,
  onWarning?: (message: string) => void,
): void {
  const message = trans('elements.tableElement.cellRenderFailed', {
    cell: tableCellKey(cell),
    message: describeError(error),
  })
  if (onWarning) {
    onWarning(message)
  } else {
    console.warn(message)
  }
}
