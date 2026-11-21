import type {
  PluginContext,
  PluginDefinition,
  PrintDocument,
} from '@printstack/print-studio'
import type { TemplateLibraryProvider } from '@printstack/print-studio/designer'

import { trans } from '@printstack/print-studio'
import {
  buildSampleInput,
  DesignerException,
} from '@printstack/print-studio/core'
import { cloneDeep } from 'es-toolkit'

import type {
  SaasClient,
  SaasExportJob,
  SaasTemplateRecord,
  SaasWorkspaceRecord,
} from './types'

import { SaasHttpError } from './errors'
import { locale, transSaas } from './locale'
import { createSaasPreferenceStorage } from './preferences'

function toTemplateEntry(client: SaasClient, record: SaasTemplateRecord) {
  return {
    id: `saas.${record.id}`,
    async load() {
      const template = record.document
        ? record
        : await client.getTemplate(record.id)
      if (!template.document) {
        throw new DesignerException(transSaas('templateFailed'), {
          code: 'saas.template-missing',
        })
      }
      return template.document
    },
    name: record.name,
    async remove() {
      await client.deleteTemplate(record.id, record.revision)
    },
    async update(document: PrintDocument) {
      await client.updateTemplate(record.id, record.revision, document)
    },
  }
}

export function createSaasTemplateProvider(
  client: SaasClient,
): TemplateLibraryProvider {
  return {
    async create(document) {
      await client.createTemplate(document)
    },
    id: 'saas',
    async list() {
      const records = await client.listTemplates()
      return records.map((record) => toTemplateEntry(client, record))
    },
    title: () => transSaas('templateSource'),
  }
}

export interface SaasPluginOptions {
  authenticate?: boolean
  awaitWorkspace?: boolean
  discoverFeatures?: boolean
  exports?: boolean
  initialRevision?: number
  initialSnapshot?: PrintDocument
  logout?: boolean
  onError?: (error: unknown) => void
  preferences?: boolean
  saveDelayMs?: number
  templates?: boolean
  workspace?: boolean
}

function isHttpStatus(error: unknown, status: number): boolean {
  return (
    (error instanceof SaasHttpError ||
      (typeof error === 'object' && error !== null && 'status' in error)) &&
    error.status === status
  )
}

function waitForNextPoll(signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted()
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort)
      resolve()
    }, 500)
    function abort(): void {
      clearTimeout(timer)
      reject(signal.reason)
    }
    signal.addEventListener('abort', abort, { once: true })
  })
}

async function waitForExport(
  client: SaasClient,
  job: SaasExportJob,
  signal: AbortSignal,
): Promise<SaasExportJob> {
  let current = job
  while (current.status === 'queued' || current.status === 'running') {
    await waitForNextPoll(signal)
    current = await client.getExport(current.id)
  }
  if (current.status !== 'completed') {
    throw new DesignerException(transSaas('exportFailed'), {
      code: 'saas.export-failed',
      detail: current.error,
    })
  }
  return current
}

function createWorkspacePersistence(
  ctx: PluginContext,
  client: SaasClient,
  options: SaasPluginOptions,
  lifecycle: WorkspaceLifecycle,
) {
  const disposers: (() => void)[] = []
  disposers.push(ctx.document.suspendPersistence())
  let disposed = false
  let revision = options.initialRevision ?? 0
  let savedSnapshot = options.initialSnapshot
    ? JSON.stringify(options.initialSnapshot)
    : ''
  let saving: Promise<void> | undefined
  let failed = false
  let retryDelay = 1000
  let conflict = false
  let initialFailure: unknown
  let ready = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let queuedChanges = false
  const initialDocument = JSON.stringify(ctx.document.getPersistentDocument())
  let initialized: Promise<void>
  if (lifecycle.preparedWorkspace !== undefined) {
    try {
      initializePreparedWorkspace(lifecycle.preparedWorkspace)
    } catch (error) {
      for (const dispose of disposers.reverse()) {
        dispose()
      }
      throw error
    }
    ready = true
    initialized = Promise.resolve()
  } else if (options.initialRevision !== undefined || options.initialSnapshot) {
    ready = true
    initialized = Promise.resolve()
  } else {
    initialized = initializeWorkspace().then(() => {
      ready = true
    })
  }
  void initialized.catch((error) => {
    initialFailure = error
    failed = true
    if (!disposed) {
      void ctx.errors.capture(error, { source: 'saas.workspace' })
    }
  })

  function initializePreparedWorkspace(
    workspace: null | SaasWorkspaceRecord,
  ): void {
    if (!workspace) {
      return
    }
    const expected = ctx.document.normalize(workspace.document)
    if (expected.skippedTypes.length > 0) {
      throw new DesignerException(
        trans('designer.documentStore.skippedElementTypesMessage', {
          elementTypes: expected.skippedTypes.join(', '),
        }),
        { code: 'document.unsupported-elements' },
      )
    }
    if (initialDocument !== JSON.stringify(expected.document)) {
      throw new Error(
        'Prepared SaaS workspace does not match the designer document',
      )
    }
    revision = workspace.revision
    savedSnapshot = initialDocument
  }

  async function initializeWorkspace(): Promise<void> {
    if (lifecycle.waitForPreviousSave) {
      await lifecycle.waitForPreviousSave
      if (disposed) {
        return
      }
    }
    const workspace = await client.getWorkspace()
    if (disposed) {
      return
    }
    if (workspace || lifecycle.validateExistingWorkspace) {
      assertWorkspaceMatches(
        JSON.stringify(ctx.document.getPersistentDocument()),
      )
    }
    if (!workspace) {
      return
    }
    const result = ctx.document.normalize(workspace.document)
    if (result.skippedTypes.length > 0) {
      throw new DesignerException(
        trans('designer.documentStore.skippedElementTypesMessage', {
          elementTypes: result.skippedTypes.join(', '),
        }),
        { code: 'document.unsupported-elements' },
      )
    }
    if (lifecycle.validateExistingWorkspace) {
      assertWorkspaceMatches(JSON.stringify(result.document))
      revision = workspace.revision
      savedSnapshot = initialDocument
      return
    }
    ctx.document.load(result.document)
    revision = workspace.revision
    savedSnapshot = JSON.stringify(ctx.document.getPersistentDocument())
  }

  function assertWorkspaceMatches(snapshot: string): void {
    if (snapshot !== initialDocument) {
      conflict = true
      throw new DesignerException(transSaas('conflict'), {
        code: 'saas.conflict',
      })
    }
  }

  function scheduleSave(): void {
    if (disposed || failed) {
      return
    }
    if (!ready) {
      queuedChanges = true
      return
    }
    clearTimeout(timer)
    timer = setTimeout(() => {
      void saveWorkspace().catch((error) => {
        if (disposed || !ready) {
          return
        }
        if (isHttpStatus(error, 409) || isHttpStatus(error, 401)) {
          failed = true
          conflict = isHttpStatus(error, 409)
        }
        const message = isHttpStatus(error, 409)
          ? transSaas('conflict')
          : transSaas('saveFailed')
        void ctx.errors.capture(
          new DesignerException(message, {
            cause: error,
            code: 'saas.save-failed',
          }),
          { source: 'saas.persistence' },
        )
        if (!failed && !disposed) {
          timer = setTimeout(scheduleSave, retryDelay)
          retryDelay = Math.min(retryDelay * 2, 30000)
        }
      })
    }, options.saveDelayMs ?? 800)
  }

  async function saveWorkspace(): Promise<void> {
    await initialized
    if (disposed) {
      return
    }
    if (initialFailure) {
      throw initialFailure
    }
    if (conflict) {
      throw new DesignerException(transSaas('conflict'), {
        code: 'saas.conflict',
      })
    }
    while (saving) {
      await saving
    }
    if (disposed) {
      return
    }
    if (failed) {
      throw new DesignerException(transSaas('saveFailed'), {
        code: 'saas.save-failed',
      })
    }
    const document = ctx.document.getPersistentDocument()
    const snapshot = JSON.stringify(document)
    if (snapshot === savedSnapshot) {
      return
    }
    const operation = (async () => {
      const result = await client.saveWorkspace(revision, document)
      revision = result.revision
      savedSnapshot = snapshot
      retryDelay = 1000
    })()
    saving = operation
    lifecycle.onSaveStarted?.(operation)
    try {
      await operation
    } finally {
      saving = undefined
    }
  }

  disposers.push(ctx.events.on('document:changed', scheduleSave))
  void initialized.then(
    () => {
      if (queuedChanges || (!options.initialSnapshot && savedSnapshot === '')) {
        queuedChanges = false
        scheduleSave()
      }
    },
    () => {},
  )
  const original = ctx.commands.get('file.save')
  const saveCommand = original ?? {
    group: 'file' as const,
    id: 'file.save',
    order: 3,
    shortcut: 'Ctrl+S',
    get title() {
      return trans('designer.builtins.saveTemplateTitle')
    },
  }
  disposers.push(
    ctx.commands.registerScoped([
      {
        ...saveCommand,
        async run() {
          clearTimeout(timer)
          await saveWorkspace()
          ctx.ui.toast(
            trans('designer.documentActions.documentSavedMessage'),
            'success',
          )
        },
        get title() {
          return saveCommand.title
        },
      },
      {
        id: 'document.save',
        async run() {
          clearTimeout(timer)
          await saveWorkspace()
        },
        get title() {
          return saveCommand.title
        },
      },
    ]),
  )

  return {
    dispose() {
      disposed = true
      clearTimeout(timer)
      for (const dispose of disposers.reverse()) {
        dispose()
      }
    },
    initialized,
    async save() {
      clearTimeout(timer)
      await saveWorkspace()
    },
  }
}

async function renderSaasExport(
  ctx: PluginContext,
  client: SaasClient,
  format: SaasExportJob['format'],
  document: PrintDocument,
  input: Record<string, unknown> | undefined,
  signal: AbortSignal,
): Promise<{ blob: Blob; warnings: string[] }> {
  let job: SaasExportJob | undefined

  try {
    job = await client.submitExport(
      format,
      document,
      input ? cloneDeep(input) : buildSampleInput(document),
    )
    signal.throwIfAborted()
    const completed = await waitForExport(client, job, signal)
    const blob = await client.downloadExport(job.id)
    signal.throwIfAborted()

    return { blob, warnings: completed.warnings }
  } finally {
    if (signal.aborted && job) {
      try {
        await client.cancelExport(job.id)
      } catch (error) {
        void ctx.errors.capture(error, { source: 'saas.export-cancel' })
      }
      signal.throwIfAborted()
    }
  }
}

function showExportResult(
  ctx: PluginContext,
  format: SaasExportJob['format'],
  warnings: string[],
): void {
  if (warnings.length > 0) {
    const actionKey = format === 'html' ? 'exportHtmlAction' : 'exportPdfAction'
    const actionName = trans(`designer.documentActions.${actionKey}`)

    ctx.ui.toast(
      trans('designer.documentActions.bindingWarningsMessage', {
        actionName,
        count: warnings.length,
      }),
    )
    console.warn(
      trans('designer.documentActions.bindingWarningsDetail', {
        actionName,
        warnings: warnings.join('\n'),
      }),
    )
  }

  const messageKey =
    format === 'html' ? 'htmlExportedMessage' : 'pdfExportedMessage'
  ctx.ui.toast(trans(`designer.documentActions.${messageKey}`), 'success')
}

function registerExportCommands(
  ctx: PluginContext,
  client: SaasClient,
): () => void {
  let controller: AbortController | undefined
  const headless =
    !ctx.commands.get('export.html') && !ctx.commands.get('export.pdf')

  const commands = (['html', 'pdf'] as const).map((format) => {
    let original = ctx.commands.get(`export.${format}`)
    if (!original && headless) {
      original = {
        group: 'export' as const,
        id: `export.${format}`,
        order: format === 'html' ? 10 : 11,
        run() {},
        get title() {
          const titleKey =
            format === 'html' ? 'exportHtmlTitle' : 'exportPdfTitle'
          return trans(`designer.builtins.${titleKey}`)
        },
      }
    }
    if (!original) {
      throw new Error(`Missing export command: ${format}`)
    }
    return {
      ...original,
      async run(_ctx: PluginContext, ...args: unknown[]) {
        if (ctx.rendering.active || ctx.ui.exportDialog) {
          return
        }
        const document = ctx.document.getDocument()
        ctx.ui.openExportDialog(format)
        try {
          const result = await ctx.rendering.runExternal(async (signal) => {
            const active = new AbortController()
            controller = active
            const abort = () => active.abort(signal.reason)
            signal.addEventListener('abort', abort, { once: true })
            if (signal.aborted) {
              abort()
            }
            try {
              const input = args[0] as Record<string, unknown> | undefined
              return await renderSaasExport(
                ctx,
                client,
                format,
                document,
                input,
                active.signal,
              )
            } finally {
              signal.removeEventListener('abort', abort)
              if (controller === active) {
                controller = undefined
              }
            }
          })
          ctx.ui.completeExportDialog()
          ctx.output.download(
            `${document.name || 'document'}.${format}`,
            result.blob,
          )
          showExportResult(ctx, format, result.warnings)
        } finally {
          ctx.ui.finishExportDialog()
        }
      },
      get title() {
        return original.title
      },
    }
  })
  const disposeCommands = ctx.commands.registerScoped(commands)
  return () => {
    controller?.abort(new DOMException('SaaS plugin disposed', 'AbortError'))
    disposeCommands()
  }
}

export function createSaasPlugin(
  client: SaasClient,
  options: SaasPluginOptions = {},
): PluginDefinition {
  const workspace = options.workspace ?? true
  const service = createSaasServicePlugin(client, {
    ...options,
    exports: options.exports ?? true,
    templates: options.templates ?? true,
    workspace,
  })
  const preferences = options.preferences ?? workspace
  if (!preferences && !options.authenticate && !options.discoverFeatures) {
    return service
  }
  return {
    manifest: {
      ...service.manifest,
      permissions: preferences
        ? [...(service.manifest.permissions ?? []), 'preferences']
        : service.manifest.permissions,
    },
    async setup(ctx) {
      const config = options.discoverFeatures
        ? await client.getConfig()
        : undefined
      if (config && config.mode !== 'saas') {
        throw new Error('The service is not configured for SaaS')
      }
      if (options.authenticate) {
        await client.getSession()
      }
      ctx.signal.throwIfAborted()
      const workspace = options.workspace ?? config?.features.workspace ?? true
      if (options.preferences ?? workspace) {
        const initial = await client.getPreferences()
        ctx.signal.throwIfAborted()
        const storage = createSaasPreferenceStorage(
          client,
          initial,
          (error) => {
            if (ctx.signal.aborted) {
              return
            }
            if (options.onError) {
              options.onError(error)
            } else {
              void ctx.errors.capture(error, { source: 'saas.preferences' })
            }
          },
        )
        ctx.onDispose(storage.dispose)
        ctx.preferences.register(storage)
      }
      if (!config) {
        return service.setup(ctx)
      }
      return createSaasServicePlugin(client, {
        ...options,
        exports: options.exports ?? config.features.exports,
        templates: options.templates ?? config.features.templates,
        workspace,
      }).setup(ctx)
    },
  }
}

interface WorkspaceLifecycle {
  onSaveStarted?: (save: Promise<void>) => void
  preparedWorkspace?: null | SaasWorkspaceRecord
  validateExistingWorkspace?: boolean
  waitForPreviousSave?: Promise<void>
}

export function createSaasServicePlugin(
  client: SaasClient,
  options: SaasPluginOptions = {},
  lifecycle: WorkspaceLifecycle = {},
): PluginDefinition {
  return {
    manifest: {
      apiVersion: '1.0',
      id: 'saas:services',
      permissions: [
        'commands',
        'locales',
        'events',
        'templates',
        'document:read',
        'document:write',
        'ui',
        'rendering',
      ],
      version: '1.0.0',
    },
    setup(ctx) {
      const disposers: (() => void)[] = []
      try {
        disposers.push(ctx.locales.register(locale))
        const persistence = options.workspace
          ? createWorkspacePersistence(ctx, client, options, lifecycle)
          : undefined
        if (persistence) {
          disposers.push(persistence.dispose)
        }
        if (options.templates) {
          disposers.push(
            ctx.templateLibrary.register(createSaasTemplateProvider(client)),
          )
        }
        if (options.workspace) {
          disposers.push(
            ctx.commands.registerScoped([
              {
                group: 'file',
                id: 'saas.downloadJson',
                order: 3.5,
                run() {
                  const document = ctx.document.getDocument()
                  ctx.output.download(
                    `${document.name || 'document'}.json`,
                    new Blob([JSON.stringify(document, null, 2)], {
                      type: 'application/json',
                    }),
                  )
                },
                get title() {
                  return transSaas('downloadJson')
                },
              },
            ]),
          )
        }
        if (options.logout) {
          disposers.push(
            ctx.commands.registerScoped([
              {
                group: 'file',
                id: 'saas.logout',
                order: 100,
                async run() {
                  await persistence?.save()
                  await client.logout()
                },
                get title() {
                  return transSaas('logout')
                },
              },
            ]),
          )
        }
        if (options.exports) {
          disposers.push(registerExportCommands(ctx, client))
        }
        function dispose(): void {
          for (const release of disposers.splice(0).reverse()) {
            release()
          }
        }
        if (options.awaitWorkspace && persistence) {
          ctx.onDispose(dispose)
          return persistence.initialized.then(() => undefined)
        }
        return dispose
      } catch (error) {
        for (const dispose of disposers.reverse()) {
          dispose()
        }
        throw error
      }
    },
  }
}
