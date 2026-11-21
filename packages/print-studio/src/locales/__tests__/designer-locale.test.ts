// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createErrorRuntime } from '@/components/error-fallback/core'
import { createLocalPreferenceStorage } from '@/designer/services/preference-storage'

import { createDesignerLocale } from '../designer-locale'
import { configureAppI18n, i18n, setLocale, trans } from '../index'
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
