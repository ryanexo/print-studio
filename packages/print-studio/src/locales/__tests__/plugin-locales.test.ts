// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computed } from 'vue'

import type { PluginContext } from '../../designer/plugins/plugin-contract'

import { createEditorRuntime } from '../../designer/context/editor-runtime'
import { configureAppI18n, setLocale } from '../index'
import { createPluginLocale, registerPluginLocale } from '../plugin-locales'
import { defaultMessages, i18n, trans } from '../runtime'

const releases: (() => void)[] = []

afterEach(() => {
  for (const release of releases.splice(0).reverse()) {
    release()
  }
  configureAppI18n({ loaders: undefined, onError: undefined })
  i18n.global.locale.value = 'zh-CN'
})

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

  it('selects a language provided only by a plugin and revalidates it after release', async () => {
    const locale = createPluginLocale('test:plugin-only', {
      'en-US': { title: 'Plugin translation' },
    })
    const onError = vi.fn()
    const loader = vi.fn(async () => {
      return {}
    })
    configureAppI18n({ loaders: [loader], onError })
    const release = registerPluginLocale(locale)
    releases.push(release)

    expect(await setLocale('en-US')).toBe(true)
    expect(locale.trans('title')).toBe('Plugin translation')
    expect(await setLocale('en-US')).toBe(true)
    expect(loader).toHaveBeenCalledOnce()
    expect(onError).not.toHaveBeenCalled()

    release()
    expect(await setLocale('en-US')).toBe(false)
    expect(i18n.global.locale.value).toBe('zh-CN')
    expect(onError).toHaveBeenCalledOnce()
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

  it('keeps a plugin locale until the last designer plugin is disposed', () => {
    const original = i18n.global.getLocaleMessage('zh-CN')
    const locale = createPluginLocale('test:shared', {
      'zh-CN': { title: 'Shared plugin' },
    })
    const plugin = {
      manifest: {
        apiVersion: '1.0' as const,
        id: locale.id,
        permissions: ['locales' as const],
        version: '1.0.0',
      },
      setup(ctx: PluginContext) {
        ctx.locales.register(locale)
      },
    }
    const first = createEditorRuntime()
    const second = createEditorRuntime()
    try {
      first.use(plugin)
      second.use(plugin)
      expect(locale.trans('title')).toBe('Shared plugin')
      first.dispose?.()
      expect(locale.trans('title')).toBe('Shared plugin')
      second.plugins.dispose(locale.id)
      expect(i18n.global.getLocaleMessage('zh-CN')).toEqual(original)
    } finally {
      first.dispose?.()
      second.dispose?.()
    }
  })

  it('checks plugin locale permissions, ownership and lifetime', () => {
    const context = createEditorRuntime()
    const locale = createPluginLocale('test:scoped', {
      'zh-CN': { title: 'Scoped' },
    })
    let api: PluginContext | undefined
    try {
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
    } finally {
      context.dispose?.()
    }
  })

  it('rolls back a locale registration when plugin setup fails', () => {
    const context = createEditorRuntime()
    const original = i18n.global.getLocaleMessage('zh-CN')
    const locale = createPluginLocale('test:failed', {
      'zh-CN': { title: 'Failed' },
    })
    try {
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
    } finally {
      context.dispose?.()
    }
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
