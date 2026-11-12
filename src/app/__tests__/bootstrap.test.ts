// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp as createVueApp } from 'vue'

import { createErrorRuntime } from '@/components/error-fallback/core'

import type { AppHandle } from '../startup/context'

import { createApp } from '../bootstrap'

const mocks = vi.hoisted(() => {
  return {
    createResources: vi.fn(),
    dismiss: vi.fn(),
    disposeDesigner: vi.fn(),
    disposeLocale: vi.fn(),
    fail: vi.fn(),
    install: vi.fn(),
    loadBuiltinDocument: vi.fn(),
    setupLocale: vi.fn(),
    showStage: vi.fn(),
    usePlugin: vi.fn(),
  }
})

const welcomeDocument = { pages: [{ id: 'page-1' }], version: 1 }

vi.mock('@/designer/components/startup/startup-loading', () => {
  return {
    createStartupLoading: () => {
      return {
        dismiss: mocks.dismiss,
        dispose: vi.fn(),
        fail: mocks.fail,
        showStage: mocks.showStage,
      }
    },
  }
})

vi.mock('../startup/vue-application', () => {
  return { createApplicationResources: mocks.createResources }
})

vi.mock('@/designer/context/editor-context', () => {
  return { installDesigner: mocks.install }
})

vi.mock('@/designer/template-library/builtin-templates', () => {
  return { loadBuiltinDocument: mocks.loadBuiltinDocument }
})

vi.mock('@/locales/setup', () => {
  return { setupAppI18n: mocks.setupLocale }
})

let handle: AppHandle | undefined

beforeEach(() => {
  vi.clearAllMocks()
  document.body.innerHTML = '<div id="app"></div>'
  localStorage.removeItem('print-studio:document')
  mocks.showStage.mockResolvedValue(undefined)
  mocks.dismiss.mockResolvedValue(undefined)
  mocks.setupLocale.mockResolvedValue(mocks.disposeLocale)
  mocks.usePlugin.mockResolvedValue(undefined)
  mocks.loadBuiltinDocument.mockResolvedValue(welcomeDocument)
  const errors = createErrorRuntime()
  mocks.createResources.mockImplementation((lifecycle) => {
    lifecycle.defer(vi.fn())
    return {
      app: createVueApp({ template: '<div data-workspace />' }),
      errors,
    }
  })
  mocks.install.mockReturnValue({
    dispose: mocks.disposeDesigner,
    errors,
    plugins: { use: mocks.usePlugin },
  })
})

afterEach(() => {
  handle?.dispose()
  handle = undefined
  document.body.innerHTML = ''
  localStorage.removeItem('print-studio:document')
})

describe('application bootstrap', () => {
  it('starts every phase, installs plugins, then owns teardown after ready', async () => {
    const cleanup: string[] = []
    mocks.disposeDesigner.mockImplementation(() => cleanup.push('designer'))
    mocks.disposeLocale.mockImplementation(() => cleanup.push('locale'))
    const prepare = vi.fn(async () => {
      return {
        designerOptions: { storage: false as const },
        dispose: () => cleanup.push('integration'),
        plugins: [{ name: 'test', setup: vi.fn() }],
      }
    })

    handle = await createApp({ prepare })

    expect(document.querySelector('[data-workspace]')).not.toBeNull()
    expect(mocks.showStage.mock.calls.flat()).toEqual([
      'modules',
      'designer',
      'locale',
      'workspace',
      'ready',
    ])
    expect(mocks.usePlugin).toHaveBeenCalledOnce()
    expect(mocks.dismiss).toHaveBeenCalledOnce()
    expect(mocks.fail).not.toHaveBeenCalled()
    expect(cleanup).toEqual([])

    handle.dispose()
    expect(document.querySelector('[data-workspace]')).toBeNull()
    expect(cleanup).toEqual(['locale', 'designer', 'integration'])
    handle.dispose()
    expect(cleanup).toHaveLength(3)
  })

  it('rolls back plugin failure without advancing to locale or mounting', async () => {
    const failure = new Error('plugin failed')
    const disposePrepared = vi.fn()
    mocks.usePlugin.mockRejectedValueOnce(failure)

    await expect(
      createApp({
        prepare: async () => {
          return {
            dispose: disposePrepared,
            plugins: [{ name: 'broken', setup: vi.fn() }],
          }
        },
      }),
    ).rejects.toBe(failure)

    expect(mocks.disposeDesigner).toHaveBeenCalledOnce()
    expect(disposePrepared).toHaveBeenCalledOnce()
    expect(mocks.setupLocale).not.toHaveBeenCalled()
    expect(mocks.fail).toHaveBeenCalledOnce()
    expect(document.querySelector('[data-workspace]')).toBeNull()
  })

  it('cleans locale watchers and prepared integration when the mount target is absent', async () => {
    document.body.innerHTML = ''
    const disposePrepared = vi.fn()

    await expect(
      createApp({
        prepare: async () => {
          return { dispose: disposePrepared }
        },
      }),
    ).rejects.toThrow('mount target')

    expect(mocks.disposeLocale).toHaveBeenCalledOnce()
    expect(mocks.disposeDesigner).toHaveBeenCalledOnce()
    expect(disposePrepared).toHaveBeenCalledOnce()
    expect(mocks.dismiss).not.toHaveBeenCalled()
  })

  it('loads the welcome template as the initial document on first use', async () => {
    handle = await createApp()

    expect(mocks.loadBuiltinDocument).toHaveBeenCalledExactlyOnceWith('welcome')
    const designerOptions = mocks.install.mock.calls[0]?.[1]
    expect(designerOptions?.storage?.get()).toBe(
      JSON.stringify(welcomeDocument),
    )
  })

  it('prefers the saved document and skips the welcome template once autosave exists', async () => {
    const savedDocument = JSON.stringify({ pages: [], version: 1 })
    localStorage.setItem('print-studio:document', savedDocument)

    handle = await createApp()

    expect(mocks.loadBuiltinDocument).not.toHaveBeenCalled()
    const designerOptions = mocks.install.mock.calls[0]?.[1]
    expect(designerOptions?.storage?.get()).toBe(savedDocument)
  })
})
