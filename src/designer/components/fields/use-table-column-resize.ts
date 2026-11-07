import type { Ref } from 'vue'

import { onBeforeUnmount } from 'vue'

import type { TableProps } from '@/elements/shared/table-style'

import { startPointerDrag } from '@/core/pointer-drag'
import { resizeTableColumnPair } from '@/elements/shared/table-structure'

export function useTableColumnResize(options: {
  commit: () => void
  onColumnSelect: (index: number) => void
  table: Ref<TableProps>
  widths: Ref<number[]>
  write: (patch: Record<string, unknown>) => void
}) {
  let stopDrag: (() => void) | undefined

  function resizeColumn(event: PointerEvent, index: number): void {
    if (event.button !== 0) {
      return
    }
    event.preventDefault()
    stopDrag?.()
    options.onColumnSelect(index)
    const target = event.currentTarget as HTMLElement
    const renderedWidth =
      target.closest('table')?.getBoundingClientRect().width ?? 0
    if (renderedWidth <= 0) {
      return
    }
    const widths = [...options.widths.value]
    const widthMm = widths.reduce((sum, width) => sum + width, 0)
    const columns = options.table.value.columns
    stopDrag = startPointerDrag({
      onEnd(_, moved) {
        if (moved) {
          options.commit()
        }
      },
      onMove(session) {
        const deltaMm =
          ((session.lastPoint.x - session.startPoint.x) * widthMm) /
          renderedWidth
        options.write({
          columns: resizeTableColumnPair(columns, widths, index, deltaMm),
        })
      },
      pointerId: event.pointerId,
      startPoint: { x: event.clientX, y: event.clientY },
      tag: 'table-column-resize',
      target,
      threshold: 2,
    })
  }

  onBeforeUnmount(() => stopDrag?.())

  return { resizeColumn }
}
