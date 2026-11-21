// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'

import { createDesigner } from '@/create-designer'
import { installBuiltinCommands } from '@/designer/commands/builtins'
import { createEditorContext } from '@/designer/context/editor-context'
import { createEditorRuntime } from '@/designer/context/editor-runtime'
import { registerBuiltinElements } from '@/elements'

import { createSaasClient } from '../integration'

registerBuiltinElements()
const contexts: ReturnType<typeof createEditorRuntime>[] = []
function editor() {
  const context = createEditorContext()
  contexts.push(context)
  return context
}
afterEach(() => {
  for (const context of contexts.splice(0)) {
    context.dispose?.()
  }
})
describe('SaaS runtime', () => {
  it('installs SaaS through the public one-line API and saves through document.save', async () => {
    const studio = createDesigner()
    const saveWorkspace = vi.fn(async (revision: number) => {
      return {
        revision: revision + 1,
        updatedAt: 1,
      }
    })
    const saas = createSaasClient({
      api: {
        getPreferences: async () => {
          return {}
        },
        getWorkspace: async () => null,
        saveWorkspace,
      },
    })
    try {
      await studio.use(saas)
      studio.document.rename('SaaS document')
      await studio.document.save()
      expect(saveWorkspace).toHaveBeenCalledOnce()
      expect(studio.plugins.status('saas:services')).toBe('enabled')
      studio.plugins.disable('saas:services')
      expect(studio.plugins.status('saas:services')).toBe('disabled')
    } finally {
      studio.dispose()
    }
  })

  it('preserves SaaS commands when UI defaults are installed after the plugin', () => {
    const context = createEditorRuntime()
    contexts.push(context)
    context.use(createSaasClient({ api: { getWorkspace: async () => null } }), {
      exports: true,
      preferences: false,
      workspace: true,
    })
    const save = context.commands.get('file.save')
    const html = context.commands.get('export.html')
    const release = installBuiltinCommands(context)
    expect(context.commands.get('file.save')).toBe(save)
    expect(context.commands.get('export.html')).toBe(html)
    context.plugins.dispose('saas:services')
    expect(context.commands.get('file.save')).toBeDefined()
    expect(context.commands.get('file.save')).not.toBe(save)
    release()
    expect(context.commands.has('file.save')).toBe(false)
  })

  it('switches SaaS preferences through context and releases remote writes on disable', async () => {
    const context = editor()
    const setPreference = vi.fn(async () => {})
    const saas = createSaasClient({
      api: {
        getPreferences: async () => {
          return {
            'print-studio:canvas-background': JSON.stringify({
              customColor: '#123456',
              preset: 'custom',
            }),
            'print-studio:theme-mode': 'system',
          }
        },
        setPreference,
      },
    })
    await context.use(saas, {
      logout: false,
      preferences: true,
      workspace: false,
    })
    expect(context.store().view.customCanvasColor).toBe('#123456')
    expect(context.store().ui.themeMode).toBe('system')
    context.store().ui.setThemeMode('light')
    await Promise.resolve()
    expect(setPreference).toHaveBeenCalledWith(
      'print-studio:theme-mode',
      'light',
    )
    context.store().view.setCanvasBackground('custom', '#abcdef')
    await Promise.resolve()
    expect(setPreference).toHaveBeenCalledTimes(2)
    context.plugins.disable('saas:services')
    context.store().view.setCanvasBackground('custom', '#000000')
    context.store().ui.setThemeMode('dark')
    await Promise.resolve()
    expect(setPreference).toHaveBeenCalledTimes(2)
  })
})
