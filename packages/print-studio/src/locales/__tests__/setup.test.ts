// @vitest-environment jsdom
import type { App } from 'vue'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, nextTick } from 'vue'

import { configureAppI18n, i18n, setLocale, trans } from '../index'
import { defaultMessages } from '../runtime'
import { setupAppI18n } from '../setup'
import { mergeTranslations } from '../utils'

let app: App

beforeEach(() => {
  localStorage.clear()
  configureAppI18n({
    loaders: undefined,
    onError: undefined,
    storage: undefined,
  })
  i18n.global.locale.value = 'zh-CN'
  i18n.global.setLocaleMessage('zh-CN', defaultMessages)
  app = createApp({ render: () => null })
})

afterEach(() => {
  app.unmount()
  localStorage.clear()
  vi.restoreAllMocks()
})

describe('app i18n setup', () => {
  it('leaves the host document language to the host when using the library runtime', async () => {
    document.documentElement.lang = 'fr'
    await setLocale('zh-CN')
    expect(document.documentElement.lang).toBe('fr')
  })

  it('installs the shared runtime and restores the persisted locale before resolving', async () => {
    localStorage.setItem('print-studio.locale', 'en')
    const messages = mergeTranslations([
      defaultMessages,
      { app: { app: { browserTitle: 'English studio' } } },
    ])
    let finishLoading: ((value: typeof messages) => void) | undefined
    configureAppI18n({
      loaders: [
        () =>
          new Promise<typeof messages>((resolve) => {
            finishLoading = resolve
          }),
      ],
    })
    const onError = vi.fn()
    const ready = vi.fn()
    const setup = setupAppI18n(app, onError).then(ready)
    app.mount(document.createElement('div'))

    expect(app.config.globalProperties.$i18n).toBeDefined()
    expect(ready).not.toHaveBeenCalled()
    finishLoading?.(messages)
    await setup

    expect(ready).toHaveBeenCalledOnce()
    expect(i18n.global.locale.value).toBe('en')
    expect(document.documentElement.lang).toBe('en')
    expect(document.title).toBe('English studio')
    expect(onError).not.toHaveBeenCalled()
  })

  it('keeps the browser title and persisted locale in sync with language changes', async () => {
    await setupAppI18n(app, vi.fn())
    app.mount(document.createElement('div'))
    expect(document.title).toBe(trans('app.app.browserTitle'))

    configureAppI18n({
      loaders: [
        async () => {
          return mergeTranslations([
            defaultMessages,
            { app: { app: { browserTitle: 'Updated studio' } } },
          ])
        },
      ],
    })
    await setLocale('en')

    expect(document.title).toBe('Updated studio')
    expect(localStorage.getItem('print-studio.locale')).toBe('en')
  })

  it('reports storage failures through the supplied error outlet and continues startup', async () => {
    const error = new Error('Storage is unavailable')
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw error
    })
    const onError = vi.fn()

    await setupAppI18n(app, onError)
    app.mount(document.createElement('div'))

    expect(onError).toHaveBeenCalledExactlyOnceWith(error)
    expect(i18n.global.locale.value).toBe('zh-CN')
    expect(document.title).toBe(trans('app.app.browserTitle'))
  })

  it('stops syncing the browser title when the app unmounts', async () => {
    await setupAppI18n(app, vi.fn())
    app.mount(document.createElement('div'))
    app.unmount()
    document.title = 'Unmounted'

    i18n.global.setLocaleMessage('zh-CN', {
      app: { app: { browserTitle: 'Changed after unmount' } },
    })
    await nextTick()

    expect(document.title).toBe('Unmounted')
  })
})
