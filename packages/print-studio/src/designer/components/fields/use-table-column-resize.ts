import type { Ref } from 'vue'

import { onBeforeUnmount, ref } from 'vue'

import type { PointerDragHandle } from '../../../core/pointer-drag'
import type { TableProps } from '../../../elements/table/table-style'

import { startPointerDrag } from '../../../core/pointer-drag'
import {
  resizeTableColumnPair,
  resizeTableLastColumn,
} from '../../../elements/table/table-structure'

/** 在一次指针会话中预览列宽，结束时将有效改动写入历史。 */
export function useTableColumnResize(options: {
  commit: () => void
  getPixelsPerMm: () => number
  onColumnSelect: (index: number) => void
  previewReferenceWidth: Ref<number | undefined>
  table: Ref<TableProps>
  widths: Ref<number[]>
  write: (patch: Record<string, unknown>) => void
}) {
  const blockedColumn = ref<null | number>(null)
  let stopDrag: PointerDragHandle | undefined

  function resizeColumn(event: PointerEvent, index: number): void {
    if (event.button !== 0) {
      return
    }
    event.preventDefault()
    stopDrag?.()
    options.onColumnSelect(index)
    const target = event.currentTarget as HTMLElement
    const pixelsPerMm = options.getPixelsPerMm()
    if (!Number.isFinite(pixelsPerMm) || pixelsPerMm <= 0) {
      return
    }
    const widths = [...options.widths.value]
    const columns = options.table.value.columns
    const outer = index === columns.length - 1
    const previousReference = options.previewReferenceWidth.value
    const reference =
      previousReference ?? widths.reduce((sum, width) => sum + width, 0)
    let changed = false
    stopDrag = startPointerDrag({
      cancelOnBlur: true,
      onCancel() {
        blockedColumn.value = null
        if (outer) {
          options.previewReferenceWidth.value = previousReference
        }
        if (changed) {
          options.write({ columns })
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
          (session.lastPoint.x - session.startPoint.x) / pixelsPerMm
        const resized = outer
          ? resizeTableLastColumn(columns, widths, deltaMm)
          : resizeTableColumnPair(columns, widths, index, deltaMm)
        const actualDelta =
          resized === columns ? 0 : resized[index].width - widths[index]
        blockedColumn.value =
          Math.abs(deltaMm - actualDelta) > 0.02 ? index : null
        const hasChange = resized !== columns
        if (outer) {
          options.previewReferenceWidth.value = hasChange
            ? reference
            : previousReference
        }
        if (hasChange || changed) {
          options.write({ columns: resized })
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
