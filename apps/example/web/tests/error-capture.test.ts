import type { App } from 'vue'

import { CanceledError } from 'axios'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { startErrorCapture } from '../src/core/errors'
import { createErrorCapturer } from '../src/core/errors/capturer'
import { AppError, SilentError } from '../src/core/errors/exceptions'

function setupCapture(previousHandler?: App['config']['errorHandler']) {
  const browser = new EventTarget()
  const onUnmount = vi.fn<App['onUnmount']>()
  const app = { config: { errorHandler: previousHandler }, onUnmount }
  const notifyError = vi.fn()
  vi.stubGlobal('window', browser)
  startErrorCapture(app as unknown as App, notifyError)
  return { app, browser, notifyError, unmount: onUnmount.mock.calls[0][0] }
}

function runtimeEvent(type: 'error' | 'unhandledrejection', reason: unknown) {
  return Object.assign(
    new Event(type, { cancelable: true }),
    type === 'error' ? { error: reason } : { reason },
  )
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('global error capture', () => {
  it('notifies once for a known error from Vue or the runtime', () => {
    const { app, browser, notifyError } = setupCapture()
    app.config.errorHandler?.(new AppError('Vue error'), null, 'setup')
    const event = runtimeEvent('error', new AppError('Runtime error'))
    browser.dispatchEvent(event)

    expect(notifyError.mock.calls).toEqual([['Vue error'], ['Runtime error']])
    expect(event.defaultPrevented).toBe(true)
  })

  it.each([new SilentError(null), new CanceledError()])(
    'silences %s without notifying',
    (error) => {
      const { browser, notifyError } = setupCapture()
      const event = runtimeEvent('unhandledrejection', error)
      browser.dispatchEvent(event)

      expect(event.defaultPrevented).toBe(true)
      expect(notifyError).not.toHaveBeenCalled()
    },
  )

  it('delegates unexpected Vue errors and preserves browser default reporting', () => {
    const previousHandler = vi.fn()
    const { app, browser, notifyError } = setupCapture(previousHandler)
    const error = new TypeError('Unexpected')
    const event = runtimeEvent('unhandledrejection', error)

    app.config.errorHandler?.(error, null, 'setup')
    browser.dispatchEvent(event)

    expect(previousHandler).toHaveBeenCalledExactlyOnceWith(
      error,
      null,
      'setup',
    )
    expect(event.defaultPrevented).toBe(false)
    expect(notifyError).not.toHaveBeenCalled()
  })

  it('reports unexpected Vue errors without rethrowing', () => {
    const report = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { app } = setupCapture()
    const error = new TypeError('Unexpected')

    app.config.errorHandler?.(error, null, 'setup')

    expect(report).toHaveBeenCalledExactlyOnceWith(
      '[未处理的异常]',
      expect.objectContaining({ source: 'vue', timing: 'setup' }),
      error,
    )
  })

  it('retains a non-Error rejection without coercing it', () => {
    const reason = Object.create(null)
    const handle = vi.fn().mockReturnValue(false)
    const context = { promise: true, source: 'runtime', timestamp: 0 } as const

    expect(createErrorCapturer({ handle }).capture(reason, context)).toBe(false)
    expect(handle.mock.calls[0][0]).toBeInstanceOf(Error)
    expect(handle.mock.calls[0][0].cause).toBe(reason)
  })

  it('restores the previous Vue handler and removes runtime listeners on unmount', () => {
    const previousHandler = vi.fn()
    const { app, browser, notifyError, unmount } = setupCapture(previousHandler)

    unmount()
    for (const type of ['error', 'unhandledrejection'] as const) {
      const event = runtimeEvent(type, new AppError('After unmount'))
      browser.dispatchEvent(event)
      expect(event.defaultPrevented).toBe(false)
    }

    expect(app.config.errorHandler).toBe(previousHandler)
    expect(notifyError).not.toHaveBeenCalled()
  })
})
