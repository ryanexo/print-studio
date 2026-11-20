import type {
  SaasClientOptions,
  SaasPreparationOptions,
} from '@/plugins/saas/types'

import { createSaasClient } from '@/plugins/saas/integration'

import type { AppBootstrapOptions } from '../bootstrap'

export interface SaasAppOptions {
  client?: SaasClientOptions
  enabled: boolean
  plugin?: SaasPreparationOptions
}

export function createSaasAppOptions(
  options: SaasAppOptions,
): AppBootstrapOptions {
  return {
    async prepare(errors) {
      const client = createSaasClient({
        ...options.client,
        hooks: {
          async onLogout() {
            if (options.client?.hooks?.onLogout) {
              await options.client.hooks.onLogout()
            } else {
              window.location.assign('/login.html')
            }
          },
          async onUnauthorized(error) {
            if (options.client?.hooks?.onUnauthorized) {
              await options.client.hooks.onUnauthorized(error)
            } else {
              window.location.replace('/login.html')
            }
          },
        },
      })
      const prepared = await client.prepare({
        ...options.plugin,
        onError:
          options.plugin?.onError ??
          ((error) => {
            void errors.capture(error, { source: 'saas.preferences' })
          }),
      })
      const preferences = new Map<string, string>()
      return {
        designerOptions: {
          ...prepared.designerOptions,
          preferenceStorage: prepared.designerOptions.preferenceStorage ?? {
            get: (key) => preferences.get(key) ?? null,
            set: (key, value) => {
              preferences.set(key, value)
            },
          },
          storage: false,
        },
        dispose: prepared.dispose,
        plugins: [prepared.plugin],
      }
    },
  }
}
