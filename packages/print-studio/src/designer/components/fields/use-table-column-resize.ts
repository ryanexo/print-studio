import type { Ref } from 'vue'

import { onBeforeUnmount, ref } from 'vue'

import type { PointerDragHandle } from '../../../core/pointer-drag'
import type { TableProps } from '../../../elements/table/table-style'

import { startPointerDrag } from '../../../core/pointer-drag'
import {
  resizeTableColumnPair,
  resizeTableColumns,
} from '../../../elements/table/table-structure'

/** 网格缩放以原列宽总和为基准，适配操作则以原外框宽度为目标。 */
export interface TableWidthReference {
  columns: number
  frame: number
}

/** 在一次指针会话中预览列宽，结束时将有效改动写入历史。 */
export function useTableColumnResize(options: {
  commit: () => void
  getElementWidth: () => number
  getPixelsPerMm: () => number
  getSelection: (index: number) => number[]
  independent: Ref<boolean>
  reference: Ref<TableWidthReference | undefined>
  table: Ref<TableProps>
  widthOnly: () => boolean
  widths: Ref<number[]>
  write: (columns: TableProps['columns'], width?: number) => void
}) {
  const blockedColumn = ref<null | number>(null)
  let stopDrag: PointerDragHandle | undefined

  function resizeColumn(event: PointerEvent, index: number): void {
    if (event.button !== 0) {
      return
    }
    event.preventDefault()
    stopDrag?.()
    const indices = options.getSelection(index)
    // 分隔线位移等于它左侧所有参与调整的列宽变化之和。
    const movingCount = indices.filter((column) => column <= index).length
    const initialWidth = options.getElementWidth()
    const target = event.currentTarget as HTMLElement
    const pixelsPerMm = options.getPixelsPerMm()
    if (!Number.isFinite(pixelsPerMm) || pixelsPerMm <= 0) {
      return
    }
    const widths = [...options.widths.value]
    const columns = options.table.value.columns
    const independent =
      !options.widthOnly() &&
      (indices.length > 1 ||
        index === columns.length - 1 ||
        event.shiftKey !== options.independent.value)
    const previousReference = options.reference.value
    const reference = previousReference ?? {
      columns: widths.reduce((sum, width) => sum + width, 0),
      frame: initialWidth,
    }
    let changed = false
    stopDrag = startPointerDrag({
      cancelOnBlur: true,
      onCancel() {
        blockedColumn.value = null
        if (independent) {
          options.reference.value = previousReference
        }
        if (changed) {
          options.write(columns, independent ? initialWidth : undefined)
        }
      },
      onEnd() {
        blockedColumn.value = null
        if (changed) {
          options.commit()
        }
      },
      onMove(session) {
        const deltaMm =
          (session.lastPoint.x - session.startPoint.x) /
          pixelsPerMm /
          movingCount
        const resized = independent
          ? resizeTableColumns(columns, widths, indices, deltaMm)
          : resizeTableColumnPair(columns, widths, index, deltaMm)
        const actualDelta =
          resized === columns ? 0 : resized[index].width - widths[index]
        blockedColumn.value =
          Math.abs(deltaMm - actualDelta) > 0.02 ? index : null
        const hasChange = resized !== columns
        if (independent) {
          options.reference.value = hasChange ? reference : previousReference
        }
        if (hasChange || changed) {
          let width: number | undefined
          if (independent) {
            width = hasChange
              ? resized.reduce((sum, column) => sum + column.width, 0)
              : initialWidth
          }
          options.write(resized, width)
        }
        changed = hasChange
      },
      pointerId: event.pointerId,
      startPoint: { x: event.clientX, y: event.clientY },
      tag: 'table-column-resize',
      target,
      threshold: 2,
    })
  }

  onBeforeUnmount(() => stopDrag?.cancel())

  return { blockedColumn, resizeColumn }
}
