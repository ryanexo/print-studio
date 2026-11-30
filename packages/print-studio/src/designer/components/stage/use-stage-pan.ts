import type { Ref } from 'vue'

import { computed, onBeforeUnmount, ref } from 'vue'

import type { EditorStore } from '../../stores/editor-store'

import { startPointerDrag } from '../../../core/pointer-drag'

export function useStagePan(
  view: EditorStore['view'],
  scrollEl: Ref<HTMLElement | null>,
) {
  const panning = ref(false)
  let stopPanning: (() => void) | undefined
  const panningClass = computed(() => {
    if (panning.value) {
      return 'cursor-grabbing select-none'
    }
    return view.spacePanning || view.activeTool === 'hand' ? 'cursor-grab' : ''
  })

  function onStagePointerDown(event: PointerEvent): void {
    if (
      !view.spacePanning &&
      view.activeTool !== 'hand' &&
      event.button !== 1
    ) {
      return
    }
    event.preventDefault()
    event.stopPropagation()
    const element = scrollEl.value
    if (!element) {
      return
    }
    stopPanning?.()
    panning.value = true
    const startX = event.clientX
    const startY = event.clientY
    const startLeft = element.scrollLeft
    const startTop = element.scrollTop
    stopPanning = startPointerDrag({
      onEnd() {
        panning.value = false
        stopPanning = undefined
      },
      onMove(session) {
        element.scrollLeft = startLeft - (session.event.clientX - startX)
        element.scrollTop = startTop - (session.event.clientY - startY)
      },
      pointerId: event.pointerId,
      startPoint: { x: startX, y: startY },
      tag: 'pan',
      target: element,
    })
  }

  onBeforeUnmount(() => stopPanning?.())

  return { onStagePointerDown, panningClass }
}
