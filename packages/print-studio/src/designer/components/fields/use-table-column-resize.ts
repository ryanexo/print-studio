import type { Ref } from 'vue'

import { onBeforeUnmount, ref } from 'vue'

import type { TableProps } from '../../../elements/table/table-style'

import { startPointerDrag } from '../../../core/pointer-drag'
import { resizeTableColumnPair } from '../../../elements/table/table-structure'

export function useTableColumnResize(options: {
  commit: () => void
  getPixelsPerMm: () => number
  onColumnSelect: (index: number) => void
  table: Ref<TableProps>
  widths: Ref<number[]>
  write: (patch: Record<string, unknown>) => void
}) {
  const blockedColumn = ref<null | number>(null)
  let stopDrag: (() => void) | undefined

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
    stopDrag = startPointerDrag({
      onEnd(_, moved) {
        blockedColumn.value = null
        if (moved) {
          options.commit()
        }
      },
      onMove(session) {
        const deltaMm =
          (session.lastPoint.x - session.startPoint.x) / pixelsPerMm
        const resized = resizeTableColumnPair(columns, widths, index, deltaMm)
        const actualDelta =
          resized === columns ? 0 : resized[index].width - widths[index]
        blockedColumn.value =
          Math.abs(deltaMm - actualDelta) > 0.02 ? index : null
        if (resized !== columns) {
          options.write({ columns: resized })
        }
      },
      pointerId: event.pointerId,
      startPoint: { x: event.clientX, y: event.clientY },
      tag: 'table-column-resize',
      target,
      threshold: 2,
    })
  }

  onBeforeUnmount(() => stopDrag?.())

  return { blockedColumn, resizeColumn }
}
