import { afterEach, describe, expect, it, vi } from 'vitest'

import type { DesignerFrameBridge } from '../frame/host'
import type { DesignerFrameProps } from '../frame/view'

// @vitest-environment jsdom
import { registerBuiltinElements } from '../../elements'
import { createEditorContext } from '../context/editor-context'
import { createDesignerFrame } from '../frame/host'

registerBuiltinElements()

vi.mock('virtual:print-studio-frame', () => {
  return { default: { css: '', script: '' } }
})

afterEach(() => {
  document.body.replaceChildren()
  vi.restoreAllMocks()
})

function mountFrame(
  disposeView = vi.fn(),
  context?: ReturnType<typeof createEditorContext>,
) {
  const props: DesignerFrameProps = {
    context,
    onDispose: vi.fn(),
    onError: vi.fn(),
    onReady: vi.fn(),
  }
  const container = document.createElement('div')
  document.body.append(container)
  const append = container.append.bind(container)

  vi.spyOn(container, 'append').mockImplementation((...nodes) => {
    append(...nodes)
    const owner = container.querySelector('iframe')?.contentDocument

    if (!owner) {
      throw new Error('Missing iframe document')
    }

    const write = owner.write.bind(owner)
    vi.spyOn(owner, 'write').mockImplementation((...content) => {
      write(...content)
      const bridge = Reflect.get(
        owner.defaultView ?? {},
        '__PRINT_STUDIO_FRAME__',
      ) as DesignerFrameBridge
      bridge.start(() => disposeView)
    })
  })

  const dispose = createDesignerFrame(container, props)
  const frame = container.querySelector('iframe')
  const view = frame?.contentWindow

  if (!frame || !view) {
    throw new Error('Missing designer iframe')
  }

  return { container, dispose, disposeView, props, view }
}

describe('designer iframe lifecycle', () => {
  it('guards the host window only while a mounted document is dirty', () => {
    const context = createEditorContext()
    const { dispose } = mountFrame(vi.fn(), context)
    const unload = () => {
      const event = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(event)
      return event.defaultPrevented
    }

    expect(unload()).toBe(false)
    context.store().document.rename('Changed')
    expect(unload()).toBe(true)
    context.store().document.load(context.store().document.getDocument())
    expect(unload()).toBe(false)
    context.store().document.rename('Changed again')
    dispose()
    expect(unload()).toBe(false)
    context.dispose?.()
  })

  it('forwards errors through the supplied handler and removes listeners on disposal', () => {
    const { container, dispose, disposeView, props, view } = mountFrame()
    const error = new Error('frame failed')
    const rejection = new Error('frame task failed')
    view.dispatchEvent(new ErrorEvent('error', { error }))
    view.dispatchEvent(
      Object.assign(new Event('unhandledrejection'), { reason: rejection }),
    )
    expect(props.onError).toHaveBeenNthCalledWith(1, error)
    expect(props.onError).toHaveBeenNthCalledWith(2, rejection)

    dispose()
    dispose()
    expect(disposeView).toHaveBeenCalledOnce()
    expect(container.children).toHaveLength(0)

    view.dispatchEvent(new ErrorEvent('error', { error }))
    view.dispatchEvent(
      Object.assign(new Event('unhandledrejection'), { reason: rejection }),
    )
    expect(props.onError).toHaveBeenCalledTimes(2)
  })

  it.each([
    'ResizeObserver loop completed with undelivered notifications.',
    'ResizeObserver loop limit exceeded',
  ])(
    'leaves browser layout diagnostics out of designer errors: %s',
    (message) => {
      const { dispose, props, view } = mountFrame()
      const diagnostic = new ErrorEvent('error', { cancelable: true, message })
      view.dispatchEvent(diagnostic)
      expect(props.onError).not.toHaveBeenCalled()
      expect(diagnostic.defaultPrevented).toBe(false)

      const error = new Error(message)
      view.dispatchEvent(new ErrorEvent('error', { error, message }))
      expect(props.onError).toHaveBeenCalledExactlyOnceWith(error)
      dispose()
    },
  )

  it('removes the iframe even when view cleanup fails', () => {
    const error = new Error('cleanup failed')
    const { container, dispose, disposeView } = mountFrame(
      vi.fn(() => {
        throw error
      }),
    )

    expect(dispose).toThrow(error)
    expect(container.children).toHaveLength(0)
    expect(dispose).not.toThrow()
    expect(disposeView).toHaveBeenCalledOnce()
  })
})
