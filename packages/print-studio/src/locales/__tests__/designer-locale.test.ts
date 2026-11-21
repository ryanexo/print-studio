// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'

import {
  configureAppI18n,
  createDesigner,
  createPluginLocale,
  createPrinter,
  registerLocaleMessages,
  registerPluginLocale,
  setLocale,
  trans,
} from '@/index'

import type { Translations } from '../types'

import { i18n } from '../runtime'

afterEach(async () => {
  configureAppI18n({
    loaders: undefined,
    onError: undefined,
    storage: undefined,
  })
  await setLocale('zh-CN')
})

describe('global locale ownership', () => {
  it('keeps registered messages and the current locale after instances are disposed', async () => {
    const release = registerLocaleMessages({
      'en-US': { custom: { title: 'Global title' } },
    })
    const plugin = createPluginLocale('test:global', {
      'en-US': { title: 'Global plugin' },
    })
    const releasePlugin = registerPluginLocale(plugin)
    const first = createDesigner()
    const second = createDesigner()
    const printer = createPrinter()
    try {
      expect(await setLocale('en-US')).toBe(true)
      first.dispose()
      printer.dispose()
      expect(i18n.global.locale.value).toBe('en-US')
      expect(trans('custom.title')).toBe('Global title')
      expect(plugin.trans('title')).toBe('Global plugin')
      second.dispose()
      expect(trans('custom.title')).toBe('Global title')
      expect(plugin.trans('title')).toBe('Global plugin')
    } finally {
      first.dispose()
      second.dispose()
      printer.dispose()
      releasePlugin()
      release()
    }
  })

  it('does not cancel a global locale load when a designer is disposed', async () => {
    let finish: (value: { custom: { title: string } }) => void = () => {}
    configureAppI18n({
      loaders: [
        () =>
          new Promise((resolve) => {
            finish = resolve
          }),
      ],
    })
    const first = createDesigner()
    const second = createDesigner()
    try {
      const loading = setLocale('en-US')
      first.dispose()
      finish({ custom: { title: 'Loaded globally' } })
      expect(await loading).toBe(true)
      expect(trans('custom.title')).toBe('Loaded globally')
    } finally {
      first.dispose()
      second.dispose()
    }
  })

  it('preserves active loader messages when a registration is released after reconfiguration', async () => {
    configureAppI18n({
      loaders: [
        async () => {
          return { custom: { title: 'Loaded title' } }
        },
      ],
    })
    const release = registerLocaleMessages({
      'en-US': { custom: { title: 'Override' } },
    })
    try {
      expect(await setLocale('en-US')).toBe(true)
      expect(trans('custom.title')).toBe('Override')

      configureAppI18n({
        loaders: [
          async () => {
            return { custom: { title: 'New title' } }
          },
        ],
      })
      release()
      expect(trans('custom.title')).toBe('Loaded title')
      expect(await setLocale('en-US')).toBe(true)
      expect(trans('custom.title')).toBe('New title')
    } finally {
      release()
    }
  })

  it('restores global registrations in order and validates them before changing messages', () => {
    const original = trans('app.app.browserTitle')
    const first = registerLocaleMessages({
      'zh-CN': { app: { app: { browserTitle: 'First' } } },
    })
    const second = registerLocaleMessages({
      'zh-CN': { app: { app: { browserTitle: 'Second' } } },
    })
    try {
      expect(trans('app.app.browserTitle')).toBe('Second')
      const invalidMessages = Object.fromEntries<Translations>([
        ['zh-CN', { app: { app: { browserTitle: 'Invalid registration' } } }],
        ['invalid_locale', { title: 'Invalid' }],
      ])
      expect(() => registerLocaleMessages(invalidMessages)).toThrow(
        'Invalid locale messages',
      )
      expect(trans('app.app.browserTitle')).toBe('Second')
      second()
      expect(trans('app.app.browserTitle')).toBe('First')
      first()
      expect(trans('app.app.browserTitle')).toBe(original)
    } finally {
      first()
      second()
    }
  })
})
