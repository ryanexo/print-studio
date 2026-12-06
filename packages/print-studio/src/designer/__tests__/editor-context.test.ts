// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import { createApp } from 'vue'

import { createErrorRuntime } from '../../components/error-fallback/core'
import { installDesigner } from '../context/editor-context'

it('releases the error adapters when the Vue application unmounts', async () => {
  const app = createApp({ render: () => null })
  const previousHandler = vi.fn()
  app.config.errorHandler = previousHandler
  const errors = createErrorRuntime({ report: vi.fn() })
  const capture = vi.spyOn(errors, 'capture')
  const context = installDesigner(app, { errors })
  app.mount(document.createElement('div'))

  try {
    window.dispatchEvent(new ErrorEvent('error', { message: 'While mounted' }))
    expect(capture).toHaveBeenCalledExactlyOnceWith(
      new Error('While mounted'),
      { source: 'browser.error' },
    )
    await Promise.resolve()
  } finally {
    app.unmount()
    context.dispose?.()
  }

  window.dispatchEvent(new ErrorEvent('error', { message: 'After unmount' }))
  expect(capture).toHaveBeenCalledTimes(1)
  expect(app.config.errorHandler).toBe(previousHandler)
})
