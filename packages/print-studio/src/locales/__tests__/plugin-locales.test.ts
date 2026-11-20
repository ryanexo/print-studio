// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { computed } from 'vue'

import type { PluginContext } from '@/designer/plugins/plugin-context'

import { createEditorRuntime } from '@/designer/context/editor-runtime'
import { createPrinter } from '@/runtime/print-renderer'

import { configureAppI18n, setLocale } from '../index'
import { createPluginLocale, registerPluginLocale } from '../plugin-locales'
import { defaultMessages, i18n, trans } from '../runtime'

const releases: (() => void)[] = []
const contexts: ReturnType<typeof createEditorRuntime>[] = []

afterEach(() => {
  for (const context of contexts.splice(0).reverse()) {
    context.dispose?.()
  }
  for (const release of releases.splice(0).reverse()) {
    release()
  }
  configureAppI18n({ loaders: undefined })
  i18n.global.locale.value = 'zh-CN'
})

function editor() {
  const context = createEditorRuntime()
  contexts.push(context)
  return context
}

describe('plugin locales', () => {
  it('isolates plugin messages from host keys and other plugin namespaces', () => {
    const original = i18n.global.getLocaleMessage('zh-CN')
    const first = createPluginLocale('test:first', {
      'zh-CN': { designer: { menuBar: { brandName: 'Plugin brand' } } },
    })
    const second = createPluginLocale('test:second', {
      'zh-CN': { designer: { menuBar: { brandName: 'Other brand' } } },
    })
    const releaseFirst = registerPluginLocale(first)
    const releaseSecond = registerPluginLocale(second)
    releases.push(releaseFirst, releaseSecond)

    expect(first.trans('designer.menuBar.brandName')).toBe('Plugin brand')
    expect(second.trans('designer.menuBar.brandName')).toBe('Other brand')
    expect(trans('designer.menuBar.brandName')).toBe(
      defaultMessages.designer.menuBar.brandName,
    )
    releaseFirst()
    expect(second.trans('designer.menuBar.brandName')).toBe('Other brand')
    releaseSecond()
    expect(i18n.global.getLocaleMessage('zh-CN')).toEqual(original)
  })

  it('uses the explicit fallback before registration and the translation after registration', () => {
    const locale = createPluginLocale('test:defaults', {
      'zh-CN': { title: '你好 {name}' },
    })
    const title = () => locale.trans('title', { name: 'Ada' }, 'Hello {name}')
    expect(title()).toBe('Hello Ada')
    releases.push(registerPluginLocale(locale))
    expect(title()).toBe('你好 Ada')
  })

  it('keeps translations reactive across host locale loading and fallback', async () => {
    const locale = createPluginLocale('test:language', {
      en: { title: 'Hello {name}' },
      'zh-CN': { fallback: '中文回退', title: '你好 {name}' },
    })
    releases.push(registerPluginLocale(locale))
    const title = computed(() => locale.trans('title', { name: 'Ada' }))
    expect(title.value).toBe('你好 Ada')
    configureAppI18n({
      loaders: [
        async () => {
          return { host: { title: 'Host' } }
        },
      ],
    })

    expect(await setLocale('en')).toBe(true)
    expect(title.value).toBe('Hello Ada')
    expect(locale.trans('fallback')).toBe('中文回退')
    expect(trans('host.title')).toBe('Host')
    expect(await setLocale('zh-CN')).toBe(true)
    expect(title.value).toBe('你好 Ada')
  })

  it('restores previous registrations when overrides unload in either order', () => {
    const original = i18n.global.getLocaleMessage('zh-CN')
    const first = createPluginLocale('test:overrides', {
      'zh-CN': { title: 'First' },
    })
    const second = createPluginLocale('test:overrides', {
      'zh-CN': { title: 'Second' },
    })
    const releaseFirst = registerPluginLocale(first)
    const releaseSecond = registerPluginLocale(second)
    releases.push(releaseFirst, releaseSecond)
    expect(first.trans('title')).toBe('Second')
    releaseSecond()
    expect(first.trans('title')).toBe('First')
    const releaseThird = registerPluginLocale(second)
    releases.push(releaseThird)
    releaseFirst()
    expect(second.trans('title')).toBe('Second')
    releaseThird()
    releaseThird()
    expect(i18n.global.getLocaleMessage('zh-CN')).toEqual(original)
  })

  it('checks permissions and ownership and revokes registration after unload', () => {
    const context = editor()
    const locale = createPluginLocale('test:scoped-locale', {
      'zh-CN': { title: 'Scoped' },
    })
    let api: PluginContext | undefined
    context.use({
      manifest: {
        apiVersion: '1.0',
        id: locale.id,
        permissions: ['locales'],
        version: '1.0.0',
      },
      setup(plugin) {
        api = plugin
        plugin.locales.register(locale)
      },
    })
    expect(locale.trans('title')).toBe('Scoped')
    expect(() =>
      api?.locales.register(createPluginLocale('test:other', {})),
    ).toThrow('must match')
    context.plugins.dispose(locale.id)
    expect(() => api?.locales.register(locale)).toThrow()

    expect(() =>
      context.use({
        manifest: { apiVersion: '1.0', id: locale.id, version: '1.0.0' },
        setup(plugin) {
          plugin.locales.register(locale)
        },
      }),
    ).toThrow('not allowed')
  })

  it('rolls back messages when plugin setup fails', () => {
    const context = editor()
    const original = i18n.global.getLocaleMessage('zh-CN')
    const locale = createPluginLocale('test:failed-locale', {
      'zh-CN': { title: 'Failed' },
    })
    expect(() =>
      context.use({
        manifest: {
          apiVersion: '1.0',
          id: locale.id,
          permissions: ['locales'],
          version: '1.0.0',
        },
        setup(plugin) {
          plugin.locales.register(locale)
          throw new Error('Setup failed')
        },
      }),
    ).toThrow('Setup failed')
    expect(i18n.global.getLocaleMessage('zh-CN')).toEqual(original)
  })

  it('keeps shared resource locales until the last consumer disposes', () => {
    const original = i18n.global.getLocaleMessage('zh-CN')
    const locale = createPluginLocale('test:startup-resource', {
      'zh-CN': { title: 'Shared' },
    })
    const resources = [{ locales: [locale] }]
    const designer = createEditorRuntime({ resources })
    contexts.push(designer)
    const printer = createPrinter({ resources })
    releases.push(printer.dispose)
    expect(locale.trans('title')).toBe('Shared')
    designer.dispose?.()
    expect(locale.trans('title')).toBe('Shared')
    printer.dispose()
    expect(i18n.global.getLocaleMessage('zh-CN')).toEqual(original)
  })

  it('validates the entire message bundle before changing shared messages', () => {
    const original = i18n.global.getLocaleMessage('zh-CN')
    const locale = createPluginLocale('test:invalid', {
      invalid_locale: { title: 'Invalid' },
      'zh-CN': { title: 'Valid' },
    })
    expect(() => registerPluginLocale(locale)).toThrow('Invalid plugin locale')
    expect(i18n.global.getLocaleMessage('zh-CN')).toEqual(original)
  })
})
