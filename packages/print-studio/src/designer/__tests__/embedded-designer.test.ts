import { createPinia, disposePinia, setActivePinia } from 'pinia'
// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

import { getSFormComponent } from '@/components/s-form'
import { createPage } from '@/core/document-model'
import { createEditorContext } from '@/designer/context/editor-context'
import { createPresetsPlugin } from '@/designer/presets'
import { getStageService } from '@/designer/services/stage-service'
import { registerBuiltinElements } from '@/elements'

registerBuiltinElements()

const contexts: ReturnType<typeof createEditorContext>[] = []

afterEach(() => {
  for (const ctx of contexts.splice(0)) {
    ctx.dispose?.()
  }
  vi.restoreAllMocks()
})

function createContext(
  options: Parameters<typeof createEditorContext>[0] = {},
) {
  const ctx = createEditorContext({
    initialDocument: {
      name: 'Saved template',
      pages: [createPage()],
      version: '1.0',
    },
    ...options,
  })
  contexts.push(ctx)
  return ctx
}

describe('embedded designer', () => {
  it('isolates documents, history, events and stage services from other instances and the host Pinia', () => {
    const host = createPinia()
    setActivePinia(host)
    const first = createContext()
    const second = createContext()
    const listener = vi.fn()
    second.events.on('document:changed', listener)
    first.store().element.add('rect')
    expect(first.store().page.active?.elements).toHaveLength(1)
    expect(second.store().page.active?.elements).toHaveLength(0)
    expect(second.store().history.canUndo).toBe(false)
    expect(listener).not.toHaveBeenCalled()
    expect(getStageService(first.store())).not.toBe(
      getStageService(second.store()),
    )
    first.dispose?.()
    expect(getSFormComponent('colorField')).toBeDefined()
    second.store().element.add('text')
    expect(second.store().page.active?.elements).toHaveLength(1)
    disposePinia(host)
  })

  it('saves an immutable snapshot and retains edits made while saving', async () => {
    let finish!: () => void
    const save = vi.fn(
      (_document: import('@/core/types').PrintDocument) =>
        new Promise<void>((resolve) => {
          finish = resolve
        }),
    )
    const ctx = createContext({ onSave: save })
    const store = ctx.store()
    store.document.rename('First edit')
    const pending = store.document.save()
    const duplicate = store.document.save()
    await Promise.resolve()
    store.document.rename('Second edit')
    finish()
    await Promise.all([pending, duplicate])
    expect(save).toHaveBeenCalledTimes(1)
    expect(save.mock.calls[0][0]).toMatchObject({ name: 'First edit' })
    expect(store.document.dirty).toBe(true)
    expect(store.document.saving).toBe(false)
  })

  it('keeps unsaved state after a failed save and resets history when loading', async () => {
    const ctx = createContext({
      onSave: async () => {
        throw new Error('offline')
      },
    })
    const store = ctx.store()
    store.document.rename('Changed')
    await expect(store.document.save()).rejects.toThrow('offline')
    expect(store.document.dirty).toBe(true)
    store.document.load({
      name: 'Reloaded',
      pages: [createPage()],
      version: '1.0',
    })
    expect(store.document.dirty).toBe(false)
    expect(store.history.canUndo).toBe(false)
    const snapshot = store.document.getDocument()
    snapshot.pages[0].name = 'Outside change'
    expect(store.page.active?.name).not.toBe('Outside change')
  })

  it('does not restore or autosave document drafts to the host localStorage by default', async () => {
    const get = vi.spyOn(Storage.prototype, 'getItem')
    const set = vi.spyOn(Storage.prototype, 'setItem')
    const ctx = createContext()
    ctx.store().document.rename('Changed')
    await nextTick()
    expect(get).not.toHaveBeenCalledWith('print-studio:document')
    expect(set).not.toHaveBeenCalledWith(
      'print-studio:document',
      expect.any(String),
    )
  })

  it('does not read or write host preferences by default', async () => {
    const key = 'print-studio:theme-mode'
    localStorage.setItem(key, 'light')
    const get = vi.spyOn(Storage.prototype, 'getItem')
    const set = vi.spyOn(Storage.prototype, 'setItem')
    try {
      const context = createContext()
      expect(context.store().ui.themeMode).toBe('dark')
      context.store().ui.setThemeMode('system')
      context.store().view.setCanvasBackground('custom', '#123456')
      context
        .store()
        .panel.toggleColumn(context.store().panel.layout.columns[0].id)
      await context.locale.initialize()
      await context.locale.set('zh-CN')
      expect(get).not.toHaveBeenCalled()
      expect(set).not.toHaveBeenCalled()
    } finally {
      localStorage.removeItem(key)
    }
  })

  it('persists preferences when enabled, using either local or custom storage', async () => {
    const key = 'print-studio:theme-mode'
    localStorage.setItem(key, 'light')
    const get = vi.spyOn(Storage.prototype, 'getItem')
    const set = vi.spyOn(Storage.prototype, 'setItem')
    try {
      const context = createContext({ persistPreferences: true })
      expect(context.store().ui.themeMode).toBe('light')
      context.store().ui.setThemeMode('system')
      expect(set).toHaveBeenCalledWith(key, 'system')

      const preferences = new Map([[key, 'light']])
      const custom = createContext({
        persistPreferences: true,
        preferenceStorage: {
          get: (name) => preferences.get(name) ?? null,
          set: (name, value) => {
            preferences.set(name, value)
          },
        },
      })
      expect(custom.store().ui.themeMode).toBe('light')
      custom.store().ui.setThemeMode('dark')
      custom.store().view.setCanvasBackground('custom', '#abcdef')
      custom
        .store()
        .panel.toggleColumn(custom.store().panel.layout.columns[0].id)
      await custom.locale.initialize()
      await custom.locale.set('zh-CN')
      expect(preferences.get(key)).toBe('dark')
      expect(preferences.has('print-studio:canvas-background')).toBe(true)
      expect(preferences.has('print-studio:panel-layout')).toBe(true)
      expect(preferences.get('print-studio.locale')).toBe('zh-CN')

      get.mockClear()
      set.mockClear()
      const ignored = createContext({
        persistPreferences: false,
        preferenceStorage: {
          get: () => {
            throw new Error('Should not read')
          },
          set: () => {
            throw new Error('Should not write')
          },
        },
      })
      ignored.store().ui.setThemeMode('light')
      expect(get).not.toHaveBeenCalled()
      expect(set).not.toHaveBeenCalled()
    } finally {
      localStorage.removeItem(key)
    }
  })

  it('preserves saved data sources until a preset is explicitly selected', async () => {
    const ctx = createContext()
    const preset = {
      key: 'order',
      label: 'Orders',
      schema: [],
      type: 'object' as const,
    }
    const presets = createPresetsPlugin({ dataSources: [preset] })
    ctx.plugins.trustHostPlugin(presets)
    ctx.plugins.use(presets)
    expect(ctx.store().dataSource.get('order')).toBeUndefined()
    await ctx.commands.execute('preset.datasource.order')
    expect(ctx.store().dataSource.get('order')).toMatchObject(preset)
    const source = ctx.store().dataSource.get('order')
    if (!source) {
      throw new Error('Preset data source was not imported')
    }
    ctx.store().dataSource.upsert({ ...source, label: 'Saved definition' })
    await ctx.commands.execute('preset.datasource.order')
    expect(ctx.store().dataSource.get('order')?.label).toBe('Saved definition')
  })

  it('restores replaced preset commands and preserves later overrides on disposal', () => {
    const ctx = createContext()
    const original = {
      id: 'preset.datasource.order',
      run: vi.fn(),
      title: 'Original',
    }
    const override = {
      id: 'preset.datasource.customer',
      run: vi.fn(),
      title: 'Override',
    }
    ctx.commands.register(original)
    const presets = createPresetsPlugin({
      dataSources: [
        { key: 'order', label: 'Orders', schema: [], type: 'object' as const },
        {
          key: 'customer',
          label: 'Customers',
          schema: [],
          type: 'object' as const,
        },
        { key: 'items', label: 'Items', schema: [], type: 'object' as const },
      ],
    })
    ctx.plugins.trustHostPlugin(presets)
    ctx.plugins.use(presets)
    ctx.commands.register(override)

    ctx.plugins.dispose('host:presets')

    expect(ctx.commands.get(original.id)).toBe(original)
    expect(ctx.commands.get(override.id)).toBe(override)
    expect(ctx.commands.has('preset.datasource.items')).toBe(false)
  })
})
