// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

import type { PrintDocument } from '@/core/types'

import { createSeedDocument } from '@/core/document-model'
import { createDesigner } from '@/create-designer'
import { createEditorContext } from '@/designer/context/editor-context'

import type { SaasClient } from '../types'

import { createSaasClient } from '../integration'
import { createSaasPreferenceStorage } from '../preferences'

function json(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    headers: { 'Content-Type': 'application/json' },
    status,
  })
}

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('optional SaaS integration', () => {
  it('cancels queued preference writes without treating them as saved', async () => {
    const setPreference = vi.fn(async () => {})
    const client = createSaasClient({ api: { setPreference } })
    const storage = createSaasPreferenceStorage(
      client,
      { theme: 'light' },
      vi.fn(),
    )
    storage.set('theme', 'dark')
    storage.deactivate()
    storage.activate()
    storage.set('theme', 'dark')
    await vi.waitFor(() => expect(setPreference).toHaveBeenCalledOnce())
    expect(setPreference).toHaveBeenCalledWith('theme', 'dark')
    expect(storage.get('theme')).toBe('dark')
    storage.dispose()
  })

  it('restores the requested preference after a pending write completes', async () => {
    let finishFirst: () => void = () => {}
    const first = new Promise<void>((resolve) => {
      finishFirst = resolve
    })
    const setPreference = vi
      .fn<(key: string, value: string) => Promise<void>>()
      .mockReturnValueOnce(first)
      .mockResolvedValue(undefined)
    const client = createSaasClient({ api: { setPreference } })
    const storage = createSaasPreferenceStorage(
      client,
      { theme: 'light' },
      vi.fn(),
    )

    storage.set('theme', 'dark')
    await vi.waitFor(() => expect(setPreference).toHaveBeenCalledOnce())
    storage.set('theme', 'blue')
    storage.deactivate()
    storage.activate()
    storage.set('theme', 'light')
    finishFirst()

    await vi.waitFor(() => expect(setPreference).toHaveBeenCalledTimes(2))
    expect(setPreference.mock.calls).toEqual([
      ['theme', 'dark'],
      ['theme', 'light'],
    ])
    expect(storage.get('theme')).toBe('light')
    storage.dispose()
  })

  it('does not roll back a newer preference when an older write fails', async () => {
    let failFirst: (error: Error) => void = () => {}
    const first = new Promise<void>((_resolve, reject) => {
      failFirst = reject
    })
    const setPreference = vi
      .fn<(key: string, value: string) => Promise<void>>()
      .mockReturnValueOnce(first)
      .mockResolvedValue(undefined)
    const onError = vi.fn()
    const client = createSaasClient({ api: { setPreference } })
    const storage = createSaasPreferenceStorage(
      client,
      { theme: 'light' },
      onError,
    )

    storage.set('theme', 'dark')
    await vi.waitFor(() => expect(setPreference).toHaveBeenCalledOnce())
    storage.deactivate()
    storage.activate()
    storage.set('theme', 'dark')
    failFirst(new Error('first write failed'))

    await vi.waitFor(() => expect(setPreference).toHaveBeenCalledTimes(2))
    expect(onError).toHaveBeenCalledOnce()
    expect(storage.get('theme')).toBe('dark')
    storage.dispose()
  })

  it('tracks a completed write when a later queued preference was canceled', async () => {
    let finishFirst: () => void = () => {}
    const first = new Promise<void>((resolve) => {
      finishFirst = resolve
    })
    const setPreference = vi
      .fn<(key: string, value: string) => Promise<void>>()
      .mockReturnValueOnce(first)
      .mockResolvedValue(undefined)
    const client = createSaasClient({ api: { setPreference } })
    const storage = createSaasPreferenceStorage(
      client,
      { theme: 'light' },
      vi.fn(),
    )

    storage.set('theme', 'dark')
    await vi.waitFor(() => expect(setPreference).toHaveBeenCalledOnce())
    storage.set('theme', 'blue')
    storage.deactivate()
    finishFirst()
    await vi.waitFor(() => expect(storage.get('theme')).toBe('dark'))
    storage.activate()
    storage.set('theme', 'blue')

    await vi.waitFor(() => expect(setPreference).toHaveBeenCalledTimes(2))
    expect(setPreference).toHaveBeenLastCalledWith('theme', 'blue')
    storage.dispose()
  })

  it('merges partial defaults and respects discovered and explicitly disabled capabilities', async () => {
    const getWorkspace = vi.fn(async () => null)
    const getPreferences = vi.fn(async () => {
      return {}
    })
    const client = createSaasClient({
      api: {
        getConfig: async () => {
          return {
            features: { exports: false, templates: false, workspace: true },
            mode: 'saas',
          }
        },
        getPreferences,
        getWorkspace,
      },
    })
    const first = createEditorContext()
    const second = createEditorContext()
    try {
      await first.use(client, { workspace: true })
      expect(getWorkspace).toHaveBeenCalledTimes(1)
      expect(getPreferences).toHaveBeenCalledTimes(1)
      expect(first.templateLibrary.get('saas')).toBeDefined()

      await second.use(client, { discoverFeatures: true, preferences: false })
      expect(getWorkspace).toHaveBeenCalledTimes(2)
      expect(getPreferences).toHaveBeenCalledTimes(1)
      expect(second.templateLibrary.get('saas')).toBeUndefined()
    } finally {
      first.dispose?.()
      second.dispose?.()
    }
  })

  it('waits for a previous workspace save before revalidating a prepared plugin', async () => {
    let remote = { document: createSeedDocument(), revision: 3, updatedAt: 1 }
    let finishSave: () => void = () => {}
    const saving = new Promise<void>((resolve) => {
      finishSave = resolve
    })
    const getWorkspace = vi.fn(async () => structuredClone(remote))
    const saveWorkspace = vi.fn(
      async (revision: number, document: PrintDocument) => {
        await saving
        remote = {
          document: structuredClone(document),
          revision: revision + 1,
          updatedAt: 2,
        }
        return { revision: remote.revision, updatedAt: remote.updatedAt }
      },
    )
    const prepared = await createSaasClient({
      api: { getWorkspace, saveWorkspace },
    }).prepare({ exports: false, preferences: false, templates: false })
    const studio = createDesigner(prepared.designerOptions)
    try {
      await studio.use(prepared.plugin)
      studio.document.rename('Pending save')
      const save = studio.document.save()
      await vi.waitFor(() => expect(saveWorkspace).toHaveBeenCalledOnce())
      studio.plugins.disable('saas:services')
      const enabling = studio.plugins.enable('saas:services')
      await Promise.resolve()
      expect(getWorkspace).toHaveBeenCalledTimes(1)

      finishSave()
      await save
      await enabling
      expect(getWorkspace).toHaveBeenCalledTimes(2)
      expect(studio.plugins.status('saas:services')).toBe('enabled')
    } finally {
      finishSave()
      studio.dispose()
      prepared.dispose()
    }
  })

  it('rechecks the remote revision when a prepared plugin is re-enabled', async () => {
    vi.useFakeTimers()
    let remote = { document: createSeedDocument(), revision: 3, updatedAt: 1 }
    const getWorkspace = vi.fn(async () => structuredClone(remote))
    const saveWorkspace = vi.fn(
      async (revision: number, document: PrintDocument) => {
        remote = {
          document: structuredClone(document),
          revision: revision + 1,
          updatedAt: 2,
        }
        return { revision: remote.revision, updatedAt: remote.updatedAt }
      },
    )
    const setPreference = vi.fn(async () => {})
    const client = createSaasClient({
      api: {
        getPreferences: async () => {
          return {}
        },
        getWorkspace,
        saveWorkspace,
        setPreference,
      },
    })
    const prepared = await client.prepare({
      exports: false,
      saveDelayMs: 10000,
      templates: false,
    })
    const studio = createDesigner(prepared.designerOptions)
    try {
      await studio.use(prepared.plugin)
      studio.document.rename('Saved once')
      await studio.document.save()
      expect(saveWorkspace.mock.calls[0][0]).toBe(3)
      studio.plugins.disable('saas:services')
      prepared.designerOptions.preferenceStorage?.set('theme', 'ignored')
      await Promise.resolve()
      expect(setPreference).not.toHaveBeenCalled()

      await studio.plugins.enable('saas:services')
      prepared.designerOptions.preferenceStorage?.set('theme', 'dark')
      await Promise.resolve()
      expect(setPreference).toHaveBeenCalledWith('theme', 'dark')
      studio.document.rename('Saved twice')
      await studio.document.save()
      expect(saveWorkspace.mock.calls[1][0]).toBe(4)
      expect(getWorkspace).toHaveBeenCalledTimes(2)

      studio.plugins.disable('saas:services')
      studio.document.rename('Local changes while disabled')
      await expect(
        studio.plugins.enable('saas:services'),
      ).rejects.toMatchObject({
        code: 'saas.conflict',
      })
      expect(studio.document.data.name).toBe('Local changes while disabled')
      expect(saveWorkspace).toHaveBeenCalledTimes(2)
      studio.document.load(remote.document)
      await studio.plugins.enable('saas:services')
      studio.plugins.uninstall('saas:services')
      await studio.use(prepared.plugin)
      expect(studio.plugins.status('saas:services')).toBe('enabled')
    } finally {
      studio.dispose()
      prepared.dispose()
    }
  })

  it('blocks preference writes while a prepared workspace is being revalidated', async () => {
    const remote = { document: createSeedDocument(), revision: 3, updatedAt: 1 }
    let complete: (value: typeof remote) => void = () => {}
    const pending = new Promise<typeof remote>((resolve) => {
      complete = resolve
    })
    const getWorkspace = vi
      .fn()
      .mockResolvedValueOnce(remote)
      .mockReturnValueOnce(pending)
    const setPreference = vi.fn(async () => {})
    const prepared = await createSaasClient({
      api: {
        getPreferences: async () => {
          return {}
        },
        getWorkspace,
        setPreference,
      },
    }).prepare({ exports: false, templates: false })
    const studio = createDesigner(prepared.designerOptions)
    try {
      const storage = prepared.designerOptions.preferenceStorage
      storage?.set('theme', 'before install')
      await studio.use(prepared.plugin)
      studio.plugins.disable('saas:services')
      const enabling = studio.plugins.enable('saas:services')
      storage?.set('theme', 'while checking workspace')
      await Promise.resolve()
      expect(setPreference).not.toHaveBeenCalled()

      complete(remote)
      await enabling
      storage?.set('theme', 'dark')
      await vi.waitFor(() => expect(setPreference).toHaveBeenCalledOnce())
      expect(setPreference).toHaveBeenCalledWith('theme', 'dark')
    } finally {
      studio.dispose()
      prepared.dispose()
    }
  })

  it('re-enables an unchanged new workspace before its first save', async () => {
    let remote: null | {
      document: PrintDocument
      revision: number
      updatedAt: number
    } = null
    const getWorkspace = vi.fn(async () => remote)
    const saveWorkspace = vi.fn(
      async (_revision: number, document: PrintDocument) => {
        remote = { document, revision: 1, updatedAt: 1 }
        return { revision: 1, updatedAt: 1 }
      },
    )
    const prepared = await createSaasClient({
      api: { getWorkspace, saveWorkspace },
    }).prepare({
      exports: false,
      preferences: false,
      saveDelayMs: 10000,
      templates: false,
    })
    const studio = createDesigner(prepared.designerOptions)
    try {
      await studio.use(prepared.plugin)
      studio.plugins.disable('saas:services')
      await studio.plugins.enable('saas:services')
      expect(studio.plugins.status('saas:services')).toBe('enabled')
      expect(getWorkspace).toHaveBeenCalledTimes(2)
      await studio.document.save()
      expect(saveWorkspace).toHaveBeenCalledOnce()
      expect(saveWorkspace.mock.calls[0][0]).toBe(0)
    } finally {
      studio.dispose()
      prepared.dispose()
    }
  })

  it('does not contact SaaS when creating the client or a normal editor', () => {
    const fetcher = vi.fn<typeof fetch>()
    const client = createSaasClient({ fetcher })
    const context = createEditorContext()
    try {
      client.createPlugin({ workspace: true })
      expect(fetcher).not.toHaveBeenCalled()
      expect(context.plugins.has('saas:services')).toBe(false)
    } finally {
      context.dispose?.()
    }
  })

  it('leaves authentication and logout to the host by default', async () => {
    const getSession = vi.fn(async () => {
      return { user: null }
    })
    const client = createSaasClient({ api: { getSession } })
    const prepared = await client.prepare({
      preferences: false,
      workspace: false,
    })
    const context = createEditorContext(prepared.designerOptions)
    try {
      context.plugins.use(prepared.plugin)
      expect(getSession).not.toHaveBeenCalled()
      expect(context.commands.has('saas.logout')).toBe(false)
    } finally {
      context.dispose?.()
    }
  })

  it('does not require a fetch implementation until a request is made', () => {
    vi.stubGlobal('fetch', undefined)
    expect(() => createSaasClient()).not.toThrow()
  })

  it('prepares and installs a remote workspace, then stops persistence on disposal', async () => {
    vi.useFakeTimers()
    const original = createSeedDocument()
    original.name = 'Remote workspace'
    const getSession = vi.fn(async () => {
      return { user: { id: 'user' } }
    })
    const getWorkspace = vi.fn(async () => {
      return { document: original, revision: 7, updatedAt: 1 }
    })
    const getPreferences = vi.fn(async () => {
      return { theme: 'dark' }
    })
    const saveWorkspace = vi.fn(
      async (revision: number, _document: PrintDocument) => {
        return { revision: revision + 1, updatedAt: 2 }
      },
    )
    const setPreference = vi.fn(async () => {})
    const client = createSaasClient({
      api: {
        getPreferences,
        getSession,
        getWorkspace,
        saveWorkspace,
        setPreference,
      },
      fetcher: vi.fn<typeof fetch>(),
    })
    const prepared = await client.prepare({
      authenticate: true,
      exports: false,
      logout: false,
      saveDelayMs: 100,
      templates: false,
      workspace: true,
    })
    const context = createEditorContext(prepared.designerOptions)
    const originalSave = context.commands.get('file.save')
    try {
      context.plugins.use(prepared.plugin)
      expect(context.store().document.data.name).toBe('Remote workspace')
      expect(prepared.designerOptions.preferenceStorage?.get('theme')).toBe(
        'dark',
      )
      await vi.advanceTimersByTimeAsync(200)
      expect(saveWorkspace).not.toHaveBeenCalled()
      context.store().document.rename('Edited')
      await nextTick()
      await vi.advanceTimersByTimeAsync(100)
      expect(saveWorkspace).toHaveBeenCalledOnce()
      expect(saveWorkspace.mock.calls[0][0]).toBe(7)
      prepared.designerOptions.preferenceStorage?.set('theme', 'light')
      await Promise.resolve()
      expect(setPreference).toHaveBeenCalledWith('theme', 'light')

      expect(context.plugins.dispose('saas:services')).toBe(true)
      expect(context.commands.get('file.save')).toBe(originalSave)
      context.store().document.rename('After disposal')
      prepared.designerOptions.preferenceStorage?.set('theme', 'blue')
      await nextTick()
      await vi.advanceTimersByTimeAsync(200)
      expect(saveWorkspace).toHaveBeenCalledOnce()
      expect(setPreference).toHaveBeenCalledOnce()
      expect(getWorkspace).toHaveBeenCalledOnce()
      expect(getSession).toHaveBeenCalledOnce()
      expect(getPreferences).toHaveBeenCalledOnce()
    } finally {
      context.dispose?.()
    }
  })

  it('registers the client with options and restores the original commands and providers', async () => {
    const fetcher = vi.fn<typeof fetch>()
    const client = createSaasClient({ fetcher })
    const context = createEditorContext()
    const save = context.commands.get('file.save')
    const html = context.commands.get('export.html')
    try {
      context.plugins.use(client, {
        exports: true,
        logout: false,
        templates: true,
        workspace: false,
      })
      expect(fetcher).not.toHaveBeenCalled()
      expect(context.templateLibrary.get('saas')).toBeDefined()
      expect(context.commands.get('export.html')).not.toBe(html)
      expect(context.commands.has('saas.logout')).toBe(false)
      context.plugins.dispose('saas:services')
      expect(context.commands.get('file.save')).toBe(save)
      expect(context.commands.get('export.html')).toBe(html)
      expect(context.templateLibrary.get('saas')).toBeUndefined()
      expect(fetcher).not.toHaveBeenCalled()
    } finally {
      context.dispose?.()
    }
  })

  it('does not restore SaaS commands after a later plugin is removed', () => {
    const client = createSaasClient()
    const context = createEditorContext()
    const original = context.commands.get('export.html')
    const later = { id: 'export.html', run: vi.fn(), title: 'Host export' }
    try {
      context.plugins.use(client, {
        exports: true,
        logout: false,
        workspace: false,
      })
      context.plugins.use({
        manifest: {
          apiVersion: '1.0',
          id: 'test:host-export',
          permissions: ['commands'],
          version: '1.0.0',
        },
        setup(ctx) {
          ctx.commands.register(later)
        },
      })
      context.plugins.dispose('saas:services')
      expect(context.commands.get('export.html')?.title).toBe(later.title)
      context.plugins.dispose('test:host-export')
      expect(context.commands.get('export.html')).toBe(original)
    } finally {
      context.dispose?.()
    }
  })

  it('stops a pending server export when the plugin is removed', async () => {
    let resolveJob: (
      value: Awaited<ReturnType<SaasClient['submitExport']>>,
    ) => void = () => {}
    const submitExport = vi.fn(
      () =>
        new Promise<Awaited<ReturnType<SaasClient['submitExport']>>>(
          (resolve) => {
            resolveJob = resolve
          },
        ),
    )
    const cancelExport = vi.fn(async () => {})
    const downloadExport = vi.fn()
    const client = createSaasClient({
      api: { cancelExport, downloadExport, submitExport },
      fetcher: vi.fn<typeof fetch>(),
    })
    const context = createEditorContext()
    try {
      context.plugins.use(client, {
        exports: true,
        logout: false,
        workspace: false,
      })
      const exporting = context.commands.execute('export.html')
      const rejection = expect(exporting).rejects.toMatchObject({
        name: 'AbortError',
      })
      await vi.waitFor(() => expect(submitExport).toHaveBeenCalledOnce())
      context.plugins.dispose('saas:services')
      resolveJob({
        createdAt: 1,
        expiresAt: 2,
        format: 'html',
        id: 'job',
        status: 'queued',
        updatedAt: 1,
        warnings: [],
      })
      await rejection
      expect(cancelExport).toHaveBeenCalledWith('job')
      expect(downloadExport).not.toHaveBeenCalled()
    } finally {
      context.dispose?.()
    }
  })

  it('uses prepared options with the public studio API', async () => {
    const document = createSeedDocument()
    document.name = 'Embedded workspace'
    const client = createSaasClient({
      api: {
        async getWorkspace() {
          return { document, revision: 3, updatedAt: 1 }
        },
      },
      fetcher: vi.fn<typeof fetch>(),
    })
    const prepared = await client.prepare({
      authenticate: false,
      exports: false,
      preferences: false,
      templates: false,
      workspace: true,
    })
    const studio = createDesigner(prepared.designerOptions)
    try {
      expect(studio.document.data.name).toBe('Embedded workspace')
    } finally {
      studio.dispose()
      prepared.dispose()
    }
  })

  it('uses configured endpoints, credentials, headers and session hooks', async () => {
    const onLogout = vi.fn()
    const onUnauthorized = vi.fn()
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json({ error: 'expired' }, 401))
      .mockResolvedValueOnce(json({ ok: true }))
    const client = createSaasClient({
      baseUrl: 'https://saas.example',
      credentials: 'omit',
      fetcher,
      headers: () => new Headers({ Authorization: 'Bearer token' }),
      hooks: { onLogout, onUnauthorized },
      paths: { session: '/custom/session' },
    })
    await expect(client.getSession()).rejects.toMatchObject({ status: 401 })
    expect(onUnauthorized).toHaveBeenCalledOnce()
    await client.logout()
    expect(onLogout).toHaveBeenCalledOnce()
    expect(fetcher.mock.calls[0][0]).toBe('https://saas.example/custom/session')
    expect(fetcher.mock.calls[0][1]?.credentials).toBe('omit')
    expect(
      new Headers(fetcher.mock.calls[0][1]?.headers).get('Authorization'),
    ).toBe('Bearer token')
    expect(fetcher.mock.calls[1][1]?.method).toBe('DELETE')
  })

  it('routes authorization and logout hooks through custom API implementations', async () => {
    const onUnauthorized = vi.fn()
    const onLogout = vi.fn()
    const logout = vi.fn(async () => {})
    const client = createSaasClient({
      api: {
        async getSession() {
          throw { status: 401 }
        },
        logout,
      },
      fetcher: vi.fn<typeof fetch>(),
      hooks: { onLogout, onUnauthorized },
    })
    await expect(client.getSession()).rejects.toEqual({ status: 401 })
    expect(onUnauthorized).toHaveBeenCalledOnce()
    await client.logout()
    expect(logout).toHaveBeenCalledOnce()
    expect(onLogout).toHaveBeenCalledOnce()
  })

  it('loads workspace before saving and does not overwrite edits made during loading', async () => {
    vi.useFakeTimers()
    let resolveWorkspace: (
      value: Awaited<ReturnType<SaasClient['getWorkspace']>>,
    ) => void = () => {}
    const getWorkspace = vi.fn(
      () =>
        new Promise<Awaited<ReturnType<SaasClient['getWorkspace']>>>(
          (resolve) => {
            resolveWorkspace = resolve
          },
        ),
    )
    const saveWorkspace = vi.fn()
    const client = createSaasClient({
      api: { getWorkspace, saveWorkspace },
      fetcher: vi.fn<typeof fetch>(),
    })
    const context = createEditorContext()
    const capture = vi.spyOn(context.errors, 'capture')
    try {
      context.plugins.use(client, {
        logout: false,
        preferences: false,
        saveDelayMs: 20,
        workspace: true,
      })
      context.store().document.rename('Local edit')
      await nextTick()
      await vi.advanceTimersByTimeAsync(20)
      const document = createSeedDocument()
      document.name = 'Remote edit'
      resolveWorkspace({ document, revision: 4, updatedAt: 1 })
      await vi.advanceTimersByTimeAsync(100)
      expect(context.store().document.data.name).toBe('Local edit')
      expect(saveWorkspace).not.toHaveBeenCalled()
      expect(capture).toHaveBeenCalledWith(
        expect.objectContaining({ code: 'saas.conflict' }),
        expect.anything(),
      )
    } finally {
      context.dispose?.()
    }
  })

  it('does not apply a delayed workspace after the plugin has been removed', async () => {
    let resolveWorkspace: (
      value: Awaited<ReturnType<SaasClient['getWorkspace']>>,
    ) => void = () => {}
    const getWorkspace = vi.fn(
      () =>
        new Promise<Awaited<ReturnType<SaasClient['getWorkspace']>>>(
          (resolve) => {
            resolveWorkspace = resolve
          },
        ),
    )
    const client = createSaasClient({
      api: { getWorkspace },
      fetcher: vi.fn<typeof fetch>(),
    })
    const context = createEditorContext()
    const name = context.store().document.data.name
    try {
      context.plugins.use(client, { preferences: false, workspace: true })
      context.plugins.dispose('saas:services')
      const document = createSeedDocument()
      document.name = 'Remote'
      resolveWorkspace({ document, revision: 1, updatedAt: 1 })
      await Promise.resolve()
      await nextTick()
      expect(context.store().document.data.name).toBe(name)
    } finally {
      context.dispose?.()
    }
  })

  it('rolls back its registrations if installation fails', () => {
    const client = createSaasClient({ fetcher: vi.fn<typeof fetch>() })
    const context = createEditorContext()
    const save = context.commands.get('file.save')
    context.commands.unregister('export.pdf')
    try {
      expect(() =>
        context.plugins.use(client, {
          exports: true,
          initialRevision: 0,
          preferences: false,
          templates: true,
          workspace: true,
        }),
      ).toThrow('Missing export command')
      expect(context.plugins.has('saas:services')).toBe(false)
      expect(context.commands.get('file.save')).toBe(save)
      expect(context.commands.has('saas.logout')).toBe(false)
      expect(context.templateLibrary.get('saas')).toBeUndefined()
    } finally {
      context.dispose?.()
    }
  })
})
