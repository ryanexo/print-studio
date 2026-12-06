// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  configureAppI18n,
  createDesigner,
  registerLocaleMessages,
  setLocale,
  trans,
} from '../..'
import { registerBuiltinElements } from '../../elements'
import { startWithLoading } from '../../startup'
import { createStartupLoading } from '../components/startup/startup-loading'
import { getDesignerContext } from '../facade/bindings'
import PrintDesigner from '../print-designer.vue'

registerBuiltinElements()

vi.mock('../components/designer-shell.vue', () => {
  return { default: { template: '<div data-workspace />' } }
})

const wrappers: ReturnType<typeof mount<typeof PrintDesigner>>[] = []

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    return setTimeout(() => callback(performance.now()), 16)
  })
  vi.stubGlobal('cancelAnimationFrame', (frame: number) => clearTimeout(frame))
  vi.stubGlobal('matchMedia', () => {
    return { matches: true }
  })
})

afterEach(async () => {
  for (const wrapper of wrappers.splice(0)) {
    wrapper.unmount()
  }
  vi.clearAllTimers()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  localStorage.clear()
  await setLocale('zh-CN')
})

function mountDesigner(
  props: InstanceType<typeof PrintDesigner>['$props'] = {},
) {
  const wrapper = mount(PrintDesigner, { props })
  wrappers.push(wrapper)
  return wrapper
}

describe('embedded startup loading', () => {
  it('shares a public studio with the designer and preserves its ownership on unmount', async () => {
    const studio = createDesigner()
    try {
      const page = studio.page.active
      if (!page) {
        throw new Error('Missing initial page')
      }
      const element = page.elements.add({
        props: { text: 'Shared' },
        type: 'text',
      })
      const wrapper = mountDesigner({ studio })
      await vi.advanceTimersByTimeAsync(1300)
      const context = getDesignerContext(studio)
      expect(wrapper.vm.context).toBe(context)
      expect(wrapper.emitted('ready')?.[0]?.[0]).toBe(context)
      expect(context.store().element.get(element.id)?.props.text).toBe('Shared')
      context
        .store()
        .element.updateProps(element.id, { text: 'Edited in designer' })
      expect(element.data?.props.text).toBe('Edited in designer')
      studio.history.undo()
      expect(element.data?.props.text).toBe('Shared')
      wrapper.unmount()
      studio.document.rename('Still active')
      expect(studio.document.data.name).toBe('Still active')
    } finally {
      studio.dispose()
    }
  })

  it('shows progress without index.html and waits for initialization before ready', async () => {
    const setup = vi.fn()
    const wrapper = mountDesigner({
      plugins: [
        {
          manifest: {
            apiVersion: '1.0',
            id: 'test:startup',
            permissions: ['commands'],
            version: '1.0.0',
          },
          setup,
        },
      ],
    })

    expect(wrapper.find('[data-startup-loading]').exists()).toBe(true)
    expect(wrapper.find('[role=progressbar]').attributes('aria-valuenow')).toBe(
      '10',
    )
    expect(wrapper.find('[data-workspace]').exists()).toBe(false)
    expect(setup).not.toHaveBeenCalled()
    expect(wrapper.emitted('ready')).toBeUndefined()

    await vi.advanceTimersByTimeAsync(150)

    expect(setup).toHaveBeenCalledOnce()
    expect(wrapper.find('[data-workspace]').exists()).toBe(true)
    expect(wrapper.find('[role=progressbar]').attributes('aria-valuenow')).toBe(
      '100',
    )
    expect(wrapper.emitted('ready')).toBeUndefined()

    await vi.advanceTimersByTimeAsync(1200)

    expect(wrapper.find('[data-startup-loading]').exists()).toBe(false)
    expect(wrapper.emitted('ready')).toHaveLength(1)
  })

  it('waits for host .use registrations before mounting the workspace', async () => {
    let release: () => void = () => {}
    const pending = new Promise<void>((resolve) => {
      release = resolve
    })
    const stages: string[] = []
    const releaseMessages = registerLocaleMessages({
      'en-US': { app: { startup: { productName: 'Localized studio' } } },
    })
    await setLocale('en-US')
    const studio = createDesigner()
    mountDesigner({
      setup(host) {
        void host.use({
          manifest: {
            apiVersion: '1.0',
            id: 'test:host-setup',
            version: '1.0.0',
          },
          setup: () => pending,
        })
      },
      startup: { onStageChange: (stage) => stages.push(stage) },
      studio,
    })

    try {
      await vi.advanceTimersByTimeAsync(100)
      expect(stages).toEqual(['modules', 'designer'])
      release()
      await vi.advanceTimersByTimeAsync(1300)
      expect(stages).toEqual(['modules', 'designer', 'workspace', 'ready'])
      expect(trans('app.startup.productName')).toBe('Localized studio')
      expect(localStorage.getItem('print-studio.locale')).toBeNull()
      await setLocale('zh-CN')
      expect(trans('app.startup.productName')).toBe('Print Studio')
    } finally {
      studio.dispose()
      releaseMessages()
    }
  })

  it('keeps a global locale request active during concurrent designer startup and disposal', async () => {
    let finish: (value: {
      app: { startup: { productName: string } }
    }) => void = () => {}
    configureAppI18n({
      loaders: [
        () =>
          new Promise((resolve) => {
            finish = resolve
          }),
      ],
    })
    const loading = setLocale('en-US')
    const first = mountDesigner()
    const second = mountDesigner()
    try {
      await vi.advanceTimersByTimeAsync(1300)
      expect(first.emitted('ready')).toHaveLength(1)
      expect(second.emitted('ready')).toHaveLength(1)
      first.unmount()
      finish({ app: { startup: { productName: 'Shared language' } } })
      expect(await loading).toBe(true)
      expect(trans('app.startup.productName')).toBe('Shared language')
      expect(second.emitted('ready')).toHaveLength(1)
    } finally {
      configureAppI18n({ loaders: undefined })
    }
  })

  it('isolates concurrent instances and cancels startup when unmounted', async () => {
    const setup = vi.fn()
    const first = mountDesigner({
      plugins: [
        {
          manifest: {
            apiVersion: '1.0',
            id: 'test:cancel',
            permissions: ['commands'],
            version: '1.0.0',
          },
          setup,
        },
      ],
    })
    const second = mountDesigner()

    first.unmount()
    await vi.advanceTimersByTimeAsync(1300)

    expect(setup).not.toHaveBeenCalled()
    expect(first.emitted('ready')).toBeUndefined()
    expect(second.emitted('ready')).toHaveLength(1)
    expect(second.find('[data-startup-loading]').exists()).toBe(false)
    expect(document.querySelector('[data-startup-loading]')).toBeNull()
  })

  it('reports initialization failures through the instance error runtime', async () => {
    const error = new Error('Plugin failed')
    const onRetry = vi.fn()
    const wrapper = mountDesigner({
      plugins: [
        {
          manifest: {
            apiVersion: '1.0',
            id: 'test:failure',
            permissions: ['commands'],
            version: '1.0.0',
          },
          setup: () => {
            throw error
          },
        },
      ],
      startup: { onRetry },
    })
    const capture = vi
      .spyOn(wrapper.vm.context.errors, 'capture')
      .mockResolvedValue({ duplicate: false, handled: true })

    await vi.advanceTimersByTimeAsync(1300)

    expect(capture).toHaveBeenCalledWith(error, { source: 'designer.startup' })
    expect(wrapper.emitted('startupFailure')).toEqual([[error]])
    expect(wrapper.emitted('ready')).toBeUndefined()
    expect(wrapper.find('[role=progressbar]').isVisible()).toBe(false)
    await wrapper
      .get('[data-component="startup-loading__retry"]')
      .trigger('click')
    expect(onRetry).toHaveBeenCalledOnce()
  })

  it('cancels an in-flight fade without emitting ready after unmount', async () => {
    let rejectAnimation: (error: Error) => void = () => {}
    const cancel = vi.fn(() =>
      rejectAnimation(new Error('Animation cancelled')),
    )
    vi.stubGlobal('matchMedia', () => {
      return { matches: false }
    })
    const animate = vi.fn(() => {
      return {
        cancel,
        finished: new Promise<void>((_resolve, reject) => {
          rejectAnimation = reject
        }),
      }
    })
    Object.defineProperty(HTMLElement.prototype, 'animate', {
      configurable: true,
      value: animate,
    })
    const wrapper = mountDesigner()

    try {
      await vi.advanceTimersByTimeAsync(1300)
      expect(animate).toHaveBeenCalledOnce()

      wrapper.unmount()
      await vi.advanceTimersByTimeAsync(0)

      expect(cancel).toHaveBeenCalledOnce()
      expect(wrapper.emitted('ready')).toBeUndefined()
    } finally {
      Reflect.deleteProperty(HTMLElement.prototype, 'animate')
    }
  })
})

describe('startup loading lifecycle', () => {
  function createLoading(
    parent: HTMLElement,
    options: { fullscreen?: boolean; onRetry?: () => void } = {},
  ) {
    return createStartupLoading(parent, {
      ...options,
      logoUrl: 'logo.png',
      translate: (key) => key,
    })
  }

  it.each([false, true])(
    'keeps the loading identity fixed when fullscreen is %s',
    (fullscreen) => {
      const parent = document.createElement('div')
      const loading = createLoading(parent, { fullscreen })
      const element = parent.querySelector('[data-startup-loading]')

      expect(element?.getAttribute('data-component')).toBe('startup-loading')
      expect(element?.getAttribute('data-fullscreen')).toBe(String(fullscreen))
      loading.dispose()
    },
  )

  it.each([0, 16])(
    'cancels a pending stage paint at %i ms',
    async (elapsed) => {
      const parent = document.createElement('div')
      parent.style.position = 'static'
      const existingStyles = document.head.querySelectorAll('style').length
      const lifetime = new AbortController()
      const start = vi.fn()
      const paint = startWithLoading(parent, start, { signal: lifetime.signal })
      const result = expect(paint).rejects.toMatchObject({ name: 'AbortError' })
      vi.advanceTimersByTime(elapsed)
      const cancelPendingPaint = vi.spyOn(
        globalThis,
        elapsed === 0 ? 'cancelAnimationFrame' : 'clearTimeout',
      )

      lifetime.abort()
      await result

      expect(cancelPendingPaint).toHaveBeenCalledOnce()
      expect(start).not.toHaveBeenCalled()
      expect(parent.childElementCount).toBe(0)
      expect(parent.style.position).toBe('static')
      expect(document.head.querySelectorAll('style')).toHaveLength(
        existingStyles,
      )
    },
  )

  it('shares a pending dismissal and cancels its minimum display timer on dispose', async () => {
    const parent = document.createElement('div')
    const loading = createLoading(parent)
    const cancelTimer = vi.spyOn(globalThis, 'clearTimeout')
    const first = loading.dismiss()
    const second = loading.dismiss()

    expect(second).toBe(first)
    loading.dispose()
    await Promise.all([first, second])

    expect(cancelTimer).toHaveBeenCalledOnce()
    expect(parent.childElementCount).toBe(0)
  })

  it('preserves the final fade frame until the view is removed', async () => {
    const parent = document.createElement('div')
    const loading = createLoading(parent)
    const element = parent.querySelector<HTMLElement>('[data-startup-loading]')
    if (!element) {
      throw new Error('Missing loading view')
    }

    const cancel = vi.fn(() => {
      expect(element.style.opacity).toBe('0')
    })
    vi.stubGlobal('matchMedia', () => {
      return { matches: false }
    })
    Object.defineProperty(element, 'animate', {
      value: () => {
        return { cancel, finished: Promise.resolve() }
      },
    })

    try {
      const dismissal = loading.dismiss()
      await vi.advanceTimersByTimeAsync(1200)
      await dismissal

      expect(cancel).toHaveBeenCalledOnce()
      expect(element.style.opacity).toBe('0')
      loading.dispose()
      expect(parent.childElementCount).toBe(0)
    } finally {
      loading.dispose()
    }
  })

  it('propagates fade failures and leaves the failure view available for retry', async () => {
    const parent = document.createElement('div')
    const onRetry = vi.fn()
    const loading = createLoading(parent, { onRetry })
    const element = parent.querySelector<HTMLElement>('[data-startup-loading]')
    if (!element) {
      throw new Error('Missing loading view')
    }

    const failure = new Error('Fade failed')
    vi.stubGlobal('matchMedia', () => {
      return { matches: false }
    })
    Object.defineProperty(element, 'animate', {
      value: () => {
        return { cancel: vi.fn(), finished: Promise.reject(failure) }
      },
    })

    try {
      const result = expect(loading.dismiss()).rejects.toBe(failure)
      await vi.advanceTimersByTimeAsync(1200)
      await result
      loading.fail()

      const retry = parent.querySelector<HTMLButtonElement>(
        '[data-component="startup-loading__retry"]',
      )
      if (!retry) {
        throw new Error('Missing retry button')
      }

      expect(element.inert).toBe(false)
      expect(retry.hidden).toBe(false)
      retry.click()
      expect(onRetry).toHaveBeenCalledOnce()
    } finally {
      loading.dispose()
    }
  })

  it('rejects overlapping shell tasks without replacing the first view', async () => {
    const parent = document.createElement('div')
    const first = startWithLoading(parent, async () => 'ready')
    const duplicate = vi.fn()

    await expect(startWithLoading(parent, duplicate)).rejects.toThrow(
      'already running',
    )
    expect(duplicate).not.toHaveBeenCalled()
    expect(parent.querySelectorAll('[data-startup-loading]')).toHaveLength(1)

    await vi.advanceTimersByTimeAsync(1300)
    await expect(first).resolves.toBe('ready')
    expect(parent.childElementCount).toBe(0)
    await expect(
      startWithLoading(parent, async () => 'next', { showLoading: false }),
    ).resolves.toBe('next')
  })
})
