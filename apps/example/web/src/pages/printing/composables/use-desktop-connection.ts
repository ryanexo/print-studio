import type { PrintClientState } from '@printstack/bridge'
import type { Ref } from 'vue'

import { createPrintClient, PrintClientError } from '@printstack/bridge'
import { MessagePlugin } from 'tdesign-vue-next'
import { computed, onBeforeUnmount, ref, watch } from 'vue'

import { extractErrorMessage as errorMessage } from '@/core/errors'
import { trans } from '@/locales'

const stateLabels: Record<PrintClientState, string> = {
  'authorization-required': '等待授权',
  connecting: '连接中',
  disconnected: '未连接',
  ready: '已连接并授权',
  reconnecting: '重新连接中',
}

/** 为示例中的桌面操作维护相同账号的连接与配对流程。 */
export function useDesktopConnection(visible: Readonly<Ref<boolean>>) {
  const busy = ref(false)
  const pairingCode = ref('')
  const needsPairingCode = ref(false)
  const client = createPrintClient({ account: '生产订单工作台' })
  const state = ref(client.state)
  const connecting = ref(false)
  const connectError = ref('')
  const authorizing = ref(false)
  const connectionHint = computed(() => {
    if (state.value !== 'authorization-required') {
      return connectError.value
    }
    if (authorizing.value) {
      return trans('desktop-connection.approvalPending')
    }
    if (needsPairingCode.value) {
      return trans('desktop-connection.codeRequired')
    }
    return trans('desktop-connection.authorizeHint')
  })
  let hasConnected = false
  const offState = client.on('state.changed', (value) => {
    if (value === 'ready' || value === 'authorization-required') {
      hasConnected = true
    }
    // Protocol may schedule a retry even if the initial handshake failed.
    if (value !== 'reconnecting' || hasConnected) {
      state.value = value
    }
  })
  const canPair = computed(
    () =>
      state.value === 'authorization-required' &&
      (/^\d{6}$/.test(pairingCode.value) ||
        (!needsPairingCode.value && pairingCode.value === '')) &&
      !connecting.value &&
      !busy.value,
  )
  const stateLabel = computed(() => stateLabels[state.value])
  let dialogRevision = 0
  let disposed = false

  async function run(action: () => Promise<void>) {
    if (busy.value) {
      return
    }
    busy.value = true
    const revision = dialogRevision
    try {
      await action()
    } catch (error) {
      if (revision !== dialogRevision) {
        return
      }
      if (
        error instanceof PrintClientError &&
        error.code === 'PAIRING_CODE_REQUIRED'
      ) {
        needsPairingCode.value = true
      } else {
        void MessagePlugin.error(errorMessage(error))
      }
    } finally {
      if (revision === dialogRevision) {
        busy.value = false
      }
    }
  }

  async function connect() {
    if (disposed || !visible.value || connecting.value || busy.value) {
      return
    }
    const revision = dialogRevision
    connecting.value = true
    connectError.value = ''
    try {
      await client.connect()
    } catch (error) {
      if (revision !== dialogRevision) {
        return
      }
      if (!hasConnected && client.state === 'reconnecting') {
        client.disconnect()
      }
      if (client.state !== 'reconnecting') {
        connectError.value = errorMessage(error)
      }
    } finally {
      if (revision === dialogRevision) {
        connecting.value = false
      }
    }
  }
  async function pair() {
    if (!canPair.value) {
      return
    }
    const revision = dialogRevision
    await run(async () => {
      authorizing.value = true
      try {
        await client.pair(pairingCode.value || undefined)
      } finally {
        if (revision === dialogRevision) {
          authorizing.value = false
        }
      }
      if (revision !== dialogRevision) {
        return
      }
      pairingCode.value = ''
      needsPairingCode.value = false
      void MessagePlugin.success('配对成功')
    })
  }
  watch(
    visible,
    (open) => {
      dialogRevision++
      if (!open) {
        hasConnected = false
        connecting.value = false
        busy.value = false
        authorizing.value = false
        connectError.value = ''
        pairingCode.value = ''
        needsPairingCode.value = false
        client.disconnect()
        return
      }
      void connect()
    },
    { flush: 'sync', immediate: true },
  )
  onBeforeUnmount(() => {
    disposed = true
    dialogRevision++
    offState()
    client.dispose()
  })
  return {
    busy,
    canPair,
    client,
    connect,
    connecting,
    connectionHint,
    pair,
    pairingCode,
    run,
    state,
    stateLabel,
  }
}
