// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createErrorRuntime } from '@/components/error-fallback/core'
import { createDesigner } from '@/create-designer'
import { createLocalPreferenceStorage } from '@/designer/services/preference-storage'

import { createDesignerLocale } from '../designer-locale'
import { configureAppI18n, i18n, setLocale, trans } from '../index'
import { createPluginLocale, registerPluginLocale } from '../plugin-locales'
import { defaultMessages } from '../runtime'

const key = 'print-studio.locale'

beforeEach(() => {
  localStorage.clear()
  configureAppI18n({ loaders: undefined })
  i18n.global.locale.value = 'zh-CN'
  i18n.global.setLocaleMessage('zh-CN', defaultMessages)
})

afterEach(() => {
  localStorage.clear()
  document.documentElement.removeAttribute('lang')
  vi.restoreAllMocks()
})

describe('designer locale', () => {
  it('does not reuse an instance-only locale after its messages are removed', async () => {
    configureAppI18n({
      loaders: [
        async () => {
          return {}
        },
      ],
    })
    const studio = createDesigner({
      localeMessages: { 'en-GB': { title: 'Instance only' } },
    })
    try {
      await expect(studio.setLocale('en-GB')).resolves.toBe(true)
      studio.dispose()
      await expect(setLocale('en-GB')).rejects.toThrow(
        'No locale messages found',
      )
      expect(i18n.global.locale.value).toBe('zh-CN')
    } finally {
      studio.dispose()
    }
  })

  it('restores active instance messages in either disposal order without losing plugin messages', async () => {
    const original = trans('app.app.browserTitle')
    const messages = (title: string) => {
      return { 'zh-CN': { app: { app: { browserTitle: title } } } }
    }
    const first = createDesigner({ localeMessages: messages('First') })
    const second = createDesigner({ localeMessages: messages('Second') })
    const plugin = createPluginLocale('test:instance-messages', {
      'zh-CN': { title: 'Plugin' },
    })
    const releasePlugin = registerPluginLocale(plugin)
    try {
      expect(trans('app.app.browserTitle')).toBe('Second')
      second.dispose()
      expect(trans('app.app.browserTitle')).toBe('First')
      const third = createDesigner({ localeMessages: messages('Third') })
      first.dispose()
      expect(trans('app.app.browserTitle')).toBe('Third')
      expect(plugin.trans('title')).toBe('Plugin')
      third.dispose()
      expect(trans('app.app.browserTitle')).toBe(original)
      expect(plugin.trans('title')).toBe('Plugin')
      await setLocale('zh-CN')
      expect(trans('app.app.browserTitle')).toBe(original)
    } finally {
      first.dispose()
      second.dispose()
      releasePlugin()
    }
  })

  it('uses the registrations still active when an asynchronous locale load finishes', async () => {
    let finish: (value: { title: string }) => void = () => {}
    configureAppI18n({
      loaders: [
        () =>
          new Promise((resolve) => {
            finish = resolve
          }),
      ],
    })
    const first = createDesigner({ localeMessages: { en: { title: 'First' } } })
    const second = createDesigner({
      localeMessages: { en: { title: 'Second' } },
    })
    try {
      const loading = first.setLocale('en')
      second.dispose()
      finish({ title: 'Base' })
      await loading
      expect(trans('title')).toBe('First')
      first.dispose()
      expect(trans('title')).toBe('Base')
    } finally {
      first.dispose()
      second.dispose()
    }
  })

  it('removes a registered message after loaders are reconfigured', async () => {
    const studio = createDesigner({
      localeMessages: { en: { title: 'Instance' } },
    })
    try {
      await studio.setLocale('en')
      expect(trans('title')).toBe('Instance')
      configureAppI18n({
        loaders: [
          async () => {
            return { title: 'New loader' }
          },
        ],
      })
      studio.dispose()
      expect(i18n.global.getLocaleMessage('en')).toEqual({})
      await setLocale('en')
      expect(trans('title')).toBe('New loader')
    } finally {
      studio.dispose()
    }
  })

  it('does not apply a locale or persist it after the requesting designer is disposed', async () => {
    let complete: (value: { title: string }) => void = () => {}
    const messages = new Promise<{ title: string }>((resolve) => {
      complete = resolve
    })
    configureAppI18n({ loaders: [() => messages] })
    const set = vi.fn()
    const studio = createDesigner({
      localeMessages: { en: { title: 'Instance' } },
      persistPreferences: true,
      preferenceStorage: { get: () => null, set },
    })
    try {
      const loading = studio.setLocale('en')
      studio.dispose()
      complete({ title: 'Base' })
      await expect(loading).resolves.toBe(false)
      expect(i18n.global.locale.value).toBe('zh-CN')
      expect(set).not.toHaveBeenCalled()
    } finally {
      studio.dispose()
    }
  })

  it('retains default messages when registered overrides are removed after loader reconfiguration', async () => {
    const original = trans('app.app.browserTitle')
    const studio = createDesigner({
      localeMessages: {
        'zh-CN': { app: { app: { browserTitle: 'Instance' } } },
      },
    })
    configureAppI18n({
      loaders: [
        async () => {
          return {}
        },
      ],
    })
    studio.dispose()
    expect(trans('app.app.browserTitle')).toBe(original)
  })

  it('leaves the host document language to the host when using the library runtime', async () => {
    document.documentElement.lang = 'fr'
    await setLocale('zh-CN')
    expect(document.documentElement.lang).toBe('fr')
  })

  it('waits for the persisted locale to load before resolving', async () => {
    localStorage.setItem(key, 'en')
    const messages = { app: { app: { browserTitle: 'English studio' } } }
    let finishLoading: ((value: typeof messages) => void) | undefined
    configureAppI18n({
      loaders: [
        () =>
          new Promise<typeof messages>((resolve) => {
            finishLoading = resolve
          }),
      ],
    })
    const locale = createDesignerLocale(
      createLocalPreferenceStorage(),
      createErrorRuntime(),
    )
    const ready = vi.fn()
    const initializing = locale.initialize().then(ready)

    expect(ready).not.toHaveBeenCalled()
    finishLoading?.(messages)
    await initializing

    expect(ready).toHaveBeenCalledOnce()
    expect(i18n.global.locale.value).toBe('en')
    expect(trans('app.app.browserTitle')).toBe('English studio')
    configureAppI18n({ loaders: undefined })
    await locale.set('zh-CN')
    expect(localStorage.getItem(key)).toBe('zh-CN')
  })

  it('reports storage read failures and continues startup', async () => {
    const error = new Error('Storage is unavailable')
    const report = vi.fn()
    const locale = createDesignerLocale(
      {
        get() {
          throw error
        },
        set: vi.fn(),
      },
      createErrorRuntime({ report }),
    )

    await locale.initialize()

    expect(report).toHaveBeenCalledOnce()
    expect(report.mock.calls[0]?.[0]).toMatchObject({ error })
    expect(i18n.global.locale.value).toBe('zh-CN')
  })
})
