// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'

import { installBrowserErrors } from './browser'
import { createErrorRuntime } from './core'
import { SilentException } from './exceptions/SilentException'

it.each([
  'Script error.',
  'ResizeObserver loop completed with undelivered notifications.',
])('reports browser errors without an exception object: %s', (message) => {
  const runtime = createErrorRuntime({ report: vi.fn() })
  const capture = vi.spyOn(runtime, 'capture')
  const dispose = installBrowserErrors(runtime)

  try {
    const event = new ErrorEvent('error', {
      cancelable: true,
      message,
    })
    window.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(false)
    expect(capture).toHaveBeenCalledExactlyOnceWith(new Error(message), {
      source: 'browser.error',
    })
  } finally {
    dispose()
  }
})

it('preserves browser error values and suppresses silent rejections', () => {
  const runtime = createErrorRuntime({ report: vi.fn() })
  const capture = vi.spyOn(runtime, 'capture')
  const dispose = installBrowserErrors(runtime)

  try {
    const error = new ErrorEvent('error', { cancelable: true, error: false })
    const reason = new SilentException('Cancelled')
    const rejection = Object.assign(
      new Event('unhandledrejection', { cancelable: true }),
      { reason },
    )
    window.dispatchEvent(error)
    window.dispatchEvent(rejection)

    expect(error.defaultPrevented).toBe(false)
    expect(rejection.defaultPrevented).toBe(true)
    expect(capture).toHaveBeenNthCalledWith(1, false, {
      source: 'browser.error',
    })
    expect(capture).toHaveBeenNthCalledWith(2, reason, {
      source: 'browser.rejection',
    })
  } finally {
    dispose()
  }
})

it.each([false, true])(
  'captures resource errors only when enabled (%s)',
  (captureResources) => {
    const runtime = createErrorRuntime({ report: vi.fn() })
    const capture = vi.spyOn(runtime, 'capture')
    const dispose = installBrowserErrors(runtime, {
      captureResources,
      suppressDefault: true,
    })
    const image = document.createElement('img')
    document.body.append(image)

    try {
      const event = new Event('error', { cancelable: true })
      image.dispatchEvent(event)
      expect(event.defaultPrevented).toBe(captureResources)
      if (captureResources) {
        expect(capture).toHaveBeenCalledExactlyOnceWith(event, {
          source: 'browser.resource',
        })
      } else {
        expect(capture).not.toHaveBeenCalled()
      }
    } finally {
      image.remove()
      dispose()
    }
  },
)
