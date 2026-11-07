// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'

import { getEventBus } from '../events'
import { startPointerDrag } from '../pointer-drag'

const disposers: (() => void)[] = []

afterEach(() => {
  for (const dispose of disposers.splice(0)) {
    dispose()
  }
})

function dispatchPointer(
  type: string,
  pointerId: number,
  clientX = 0,
  clientY = 0,
): void {
  const event = new MouseEvent(type, { clientX, clientY })
  Object.defineProperty(event, 'pointerId', { value: pointerId })
  window.dispatchEvent(event)
}

describe('pointer drag lifecycle', () => {
  it.each(['pointercancel', 'blur', 'dispose'])(
    'separates cancellation from completion for %s',
    (reason) => {
      const onCancel = vi.fn()
      const onEnd = vi.fn()
      const onMove = vi.fn()
      const handle = startPointerDrag({
        cancelOnBlur: true,
        onCancel,
        onEnd,
        onMove,
        pointerId: 1,
        startPoint: { x: 0, y: 0 },
        target: document.createElement('div'),
      })
      disposers.push(handle)
      dispatchPointer('pointermove', 1, 10, 20)
      dispatchPointer('pointercancel', 2)
      expect(onCancel).not.toHaveBeenCalled()
      if (reason === 'dispose') {
        handle.cancel()
      } else if (reason === 'blur') {
        window.dispatchEvent(new Event('blur'))
      } else {
        dispatchPointer('pointercancel', 1)
      }
      dispatchPointer('pointermove', 1, 20, 30)
      dispatchPointer('pointerup', 1)
      expect(onCancel).toHaveBeenCalledExactlyOnceWith(expect.any(Object), true)
      expect(onEnd).not.toHaveBeenCalled()
      expect(onMove).toHaveBeenCalledTimes(1)
    },
  )

  it('filters pointer ids, applies the threshold and emits one start/end pair', () => {
    const onEvent = vi.fn()
    const onMove = vi.fn()
    const onEnd = vi.fn()
    disposers.push(getEventBus().on('*', onEvent))
    disposers.push(
      startPointerDrag({
        onEnd,
        onMove,
        pointerId: 1,
        startClient: { x: 10, y: 10 },
        startPoint: { x: 0, y: 0 },
        tag: 'test',
        target: document.createElement('div'),
        threshold: 3,
      }),
    )

    dispatchPointer('pointermove', 2, 50, 50)
    dispatchPointer('pointerup', 2)
    dispatchPointer('pointermove', 1, 11, 10)
    expect(onMove).not.toHaveBeenCalled()
    dispatchPointer('pointermove', 1, 15, 10)
    dispatchPointer('pointermove', 1, 20, 10)
    dispatchPointer('pointerup', 1)
    dispatchPointer('pointermove', 1, 30, 10)
    dispatchPointer('pointerup', 1)

    expect(onMove).toHaveBeenCalledTimes(2)
    expect(onEnd).toHaveBeenCalledExactlyOnceWith(expect.any(Object), true)
    expect(onEvent.mock.calls).toEqual([
      ['drag:start', { tag: 'test' }],
      ['drag:end', { moved: true, tag: 'test' }],
    ])
  })

  it('finishes cancelled gestures and removes move listeners', () => {
    const onMove = vi.fn()
    const onEnd = vi.fn()
    disposers.push(
      startPointerDrag({
        onEnd,
        onMove,
        pointerId: 1,
        startPoint: { x: 0, y: 0 },
        target: document.createElement('div'),
      }),
    )

    dispatchPointer('pointercancel', 1)
    dispatchPointer('pointermove', 1, 20, 10)
    expect(onEnd).toHaveBeenCalledExactlyOnceWith(expect.any(Object), false)
    expect(onMove).not.toHaveBeenCalled()
  })

  it('returns an idempotent cleanup that finishes active gestures', () => {
    const onMove = vi.fn()
    const onEnd = vi.fn()
    const target = document.createElement('div')
    const releaseCapture = vi.fn()
    target.releasePointerCapture = releaseCapture
    const dispose = startPointerDrag({
      onEnd,
      onMove,
      pointerId: 1,
      startPoint: { x: 0, y: 0 },
      target,
    })
    disposers.push(dispose)

    dispatchPointer('pointermove', 1, 10, 20)
    dispose()
    dispose()
    dispatchPointer('pointermove', 1, 20, 30)
    dispatchPointer('pointerup', 1)

    expect(onMove).toHaveBeenCalledTimes(1)
    expect(onEnd).toHaveBeenCalledExactlyOnceWith(expect.any(Object), true)
    expect(releaseCapture).toHaveBeenCalledExactlyOnceWith(1)
  })
})
