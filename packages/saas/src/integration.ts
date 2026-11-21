import type { PluginContext, PluginDefinition } from '@printstack/print-studio'

import type {
  PreparedSaas,
  SaasClient,
  SaasClientOptions,
  SaasHooks,
  SaasIntegration,
  SaasPreparationOptions,
} from './types'

import { createSaasHttpClient } from './client'
import { createSaasPlugin, createSaasServicePlugin } from './plugin'
import { createSaasPreferenceStorage } from './preferences'

function withUnauthorizedHook(
  client: SaasClient,
  hooks?: SaasHooks,
): SaasClient {
  if (!hooks?.onUnauthorized) {
    return client
  }

  async function handleError(error: unknown): Promise<never> {
    if (
      typeof error === 'object' &&
      error !== null &&
      'status' in error &&
      error.status === 401
    ) {
      await hooks?.onUnauthorized?.(error)
    }
    throw error
  }

  return new Proxy(client, {
    get(target, name, receiver) {
      const value: unknown = Reflect.get(target, name, receiver)
      if (typeof value !== 'function') {
        return value
      }
      return (...args: unknown[]) => {
        try {
          const result: Promise<unknown> = Reflect.apply(value, target, args)
          return result.catch(handleError)
        } catch (error) {
          return handleError(error)
        }
      }
    },
  })
}

export function createSaasClient(
  options: SaasClientOptions = {},
): SaasIntegration {
  const client = withUnauthorizedHook(
    { ...createSaasHttpClient(options), ...options.api },
    options.hooks,
  )

  async function prepare(
    settings: SaasPreparationOptions = {},
  ): Promise<PreparedSaas> {
    const config = settings.discoverFeatures
      ? await client.getConfig()
      : undefined
    if (config && config.mode !== 'saas') {
      throw new Error('The service is not configured for SaaS')
    }
    if (settings.authenticate) {
      await client.getSession()
    }
    const workspaceEnabled =
      settings.workspace ?? config?.features.workspace ?? true
    const preferencesEnabled = settings.preferences ?? workspaceEnabled
    const [workspace, preferences] = await Promise.all([
      workspaceEnabled ? client.getWorkspace() : Promise.resolve(null),
      preferencesEnabled ? client.getPreferences() : Promise.resolve({}),
    ])
    let errors: PluginContext['errors'] | undefined
    let disposed = false
    let installed = false
    const pendingErrors: unknown[] = []
    const preferenceStorage = createSaasPreferenceStorage(
      client,
      preferences,
      (error) => {
        if (settings.onError) {
          settings.onError(error)
        } else if (errors) {
          void errors.capture(error, { source: 'saas.preferences' })
        } else {
          pendingErrors.push(error)
        }
      },
    )
    preferenceStorage.deactivate()
    const serviceOptions = {
      exports: settings.exports ?? config?.features.exports ?? true,
      logout: settings.logout,
      saveDelayMs: settings.saveDelayMs,
      templates: settings.templates ?? config?.features.templates ?? true,
      workspace: workspaceEnabled,
    }
    let pendingSave: Promise<void> | undefined
    // 等待已发出的写入结束后再读取服务端，原调用者仍负责处理写入失败。
    function trackSave(save: Promise<void>): void {
      const settled = save.then(
        () => {},
        () => {},
      )
      pendingSave = settled
      void settled.then(() => {
        if (pendingSave === settled) {
          pendingSave = undefined
        }
      })
    }
    const initialPlugin = createSaasServicePlugin(integration, serviceOptions, {
      onSaveStarted: trackSave,
      preparedWorkspace: workspace,
    })
    let initialized = false
    const plugin: PluginDefinition = {
      manifest: initialPlugin.manifest,
      setup(ctx) {
        if (disposed || installed) {
          throw new Error('Prepared SaaS integration has already been used')
        }
        installed = true
        errors = ctx.errors
        ctx.onDispose(() => {
          installed = false
          preferenceStorage.deactivate()
          errors = undefined
        })
        for (const error of pendingErrors.splice(0)) {
          void errors.capture(error, { source: 'saas.preferences' })
        }
        const service = initialized
          ? createSaasServicePlugin(
              integration,
              { ...serviceOptions, awaitWorkspace: true },
              {
                onSaveStarted: trackSave,
                validateExistingWorkspace: true,
                waitForPreviousSave: pendingSave,
              },
            )
          : initialPlugin
        const result = service.setup(ctx)
        initialized = true
        if (result instanceof Promise) {
          return result.then(() => {
            ctx.signal.throwIfAborted()
            preferenceStorage.activate()
          })
        }
        preferenceStorage.activate()
        return result
      },
    }
    return {
      designerOptions: {
        initialDocument: workspace?.document,
        persistPreferences: preferencesEnabled,
        preferenceStorage: preferencesEnabled ? preferenceStorage : undefined,
        ...(workspaceEnabled ? { storage: false as const } : {}),
        strictInitialDocument: workspaceEnabled,
      },
      dispose() {
        if (installed) {
          throw new Error(
            'Remove the SaaS plugin before disposing its preparation',
          )
        }
        disposed = true
        preferenceStorage.dispose()
      },
      plugin,
    }
  }

  const integration: SaasIntegration = {
    ...client,
    createPlugin(settings) {
      return createSaasPlugin(integration, settings)
    },
    async logout() {
      await client.logout()
      await options.hooks?.onLogout?.()
    },
    prepare,
  }
  return integration
}
