import { createPinia, disposePinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

import type { PointerDragHandle } from '../../core/pointer-drag'

import { createErrorRuntime } from '../../components/error-fallback/core'
// @vitest-environment jsdom
import { registerBuiltinElements } from '../../elements'
import { startStagePointerDrag } from '../interactions/pointer-drag'
import { bindEditorErrors } from '../services/editor-resources'
import { useEditorStore } from '../stores/editor-store'

registerBuiltinElements()

let pinia: ReturnType<typeof createPinia>
let frames: FrameRequestCallback[]
const drags: PointerDragHandle[] = []

function move(x: number, y: number): void {
  const event = new MouseEvent('pointermove', { clientX: x, clientY: y })
  Object.defineProperty(event, 'pointerId', { value: 1 })
  window.dispatchEvent(event)
}

function release(): void {
  const event = new MouseEvent('pointerup')
  Object.defineProperty(event, 'pointerId', { value: 1 })
  window.dispatchEvent(event)
}

beforeEach(() => {
  localStorage.clear()
  pinia = createPinia()
  setActivePinia(pinia)
  frames = []
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    frames.push(callback)
    return frames.length
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    frames[id - 1] = () => {}
  })
})

afterEach(() => {
  for (const drag of drags.splice(0)) {
    drag.cancel()
  }
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  disposePinia(pinia)
})

describe('stage pointer drag frame coalescing', () => {
  function start(onMove: (x: number) => void, onEnd = vi.fn()) {
    const drag = startStagePointerDrag(useEditorStore(), {
      onEnd,
      onMove: (session) => onMove(session.lastPoint.x),
      pointerId: 1,
      startPoint: { x: 0, y: 0 },
      target: document.createElement('div'),
    })
    drags.push(drag)
    return drag
  }

  it('merges moves within a frame into one update using the latest position', () => {
    const onMove = vi.fn()
    start(onMove)
    move(1, 0)
    move(2, 0)
    move(3, 0)
    expect(onMove).not.toHaveBeenCalled()
    expect(frames).toHaveLength(1)
    frames[0](0)
    expect(onMove).toHaveBeenCalledTimes(1)
    expect(onMove).toHaveBeenCalledWith(3)
  })

  it('flushes the pending move before ending the drag', () => {
    const onMove = vi.fn()
    const onEnd = vi.fn()
    start(onMove, onEnd)
    move(5, 0)
    release()
    expect(onMove).toHaveBeenCalledWith(5)
    expect(onEnd).toHaveBeenCalledTimes(1)
    expect(onMove.mock.invocationCallOrder[0]).toBeLessThan(
      onEnd.mock.invocationCallOrder[0],
    )
  })

  it.each(['frame', 'end'])(
    'routes pending move failures to the editor runtime during %s and cleans up',
    async (phase) => {
      const store = useEditorStore()
      const errors = createErrorRuntime({ report: vi.fn() })
      const capture = vi.spyOn(errors, 'capture')
      bindEditorErrors(store, errors)
      const failure = new Error('Pending move failed')
      const onMove = vi.fn(() => {
        throw failure
      })
      const onEnd = vi.fn()
      const drag = start(onMove, onEnd)
      move(5, 0)

      if (phase === 'frame') {
        expect(() => frames[0](0)).not.toThrow()
      }
      expect(() => drag()).not.toThrow()
      expect(onEnd).toHaveBeenCalledTimes(1)
      expect(capture).toHaveBeenCalledExactlyOnceWith(failure, {
        metadata: { tag: undefined },
        source: 'drag.move',
      })

      store.view.setZoom(2)
      await nextTick()
      await nextTick()
      move(10, 0)
      frames[0](0)
      expect(onMove).toHaveBeenCalledTimes(1)
    },
  )

  it('consumes the pending move when the viewport refreshes before the frame', async () => {
    const onMove = vi.fn()
    start(onMove)
    move(5, 0)
    useEditorStore().view.setZoom(2)
    await nextTick()
    await nextTick()
    expect(onMove).toHaveBeenCalledExactlyOnceWith(5)
    frames[0](0)
    expect(onMove).toHaveBeenCalledTimes(1)
  })
})
