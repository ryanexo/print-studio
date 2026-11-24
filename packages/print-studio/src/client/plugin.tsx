import { defineComponent, onBeforeUnmount, ref } from 'vue'

import type { PluginDefinition } from '@/designer/plugins/types'

import { trans } from '@/locales/runtime'

import type { ConnectionViewHandle, PrintConnection } from './connection'

import { connectionStateLabel } from './labels'

/** 将共享打印连接接入设计器面板。 */
export function createConnectionPlugin(
  connection: PrintConnection,
): PluginDefinition {
  return {
    manifest: {
      apiVersion: '1.0',
      id: 'printstack:desktop-connection',
      permissions: ['panels'],
      version: '0.1.0',
    },
    setup(context) {
      let view: ConnectionViewHandle | undefined
      function capture(error: unknown): void {
        if (!context.signal.aborted) {
          void context.errors.capture(error, { source: 'desktop.connection' })
        }
      }

      const Panel = defineComponent({
        setup() {
          const snapshot = ref(connection.getStatus())
          const unsubscribe = connection.subscribe((next) => {
            snapshot.value = next
          })
          onBeforeUnmount(unsubscribe)
          return () => (
            <section style="padding:16px;display:grid;gap:12px">
              <strong>{trans('client.connection.clientTitle')}</strong>
              <span role="status">
                {connectionStateLabel(snapshot.value.state)}
              </span>
              <button
                onClick={() => {
                  view?.close()
                  try {
                    view = connection.open({ onError: capture })
                  } catch (error) {
                    capture(error)
                  }
                }}
                type="button"
              >
                {trans('client.connection.open')}
              </button>
            </section>
          )
        },
      })
      context.panels.register({
        component: Panel,
        icon: 'print',
        id: 'desktop-connection',
        title: () => trans('client.connection.panelTitle'),
      })
      // 连接失败已写入状态快照，离线时面板保持可用。
      void connection.connect().catch(() => undefined)
      return () => view?.close()
    },
  }
}
