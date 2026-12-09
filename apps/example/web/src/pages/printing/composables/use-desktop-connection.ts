import type { PrintClientState } from '@printstack/bridge'
import type { Ref } from 'vue'

import { createPrintClient, PrintClientError } from '@printstack/bridge'
import { MessagePlugin } from 'tdesign-vue-next'
import { computed, onBeforeUnmount, ref, watch } from 'vue'

import { extractErrorMessage as errorMessage } from '@/core/errors'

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
  const client = createPrintClient({ account: '生产订单工作台' })
  const state = ref(client.state)
  const connecting = ref(false)
  const connectionHint = ref('')
  const offState = client.on('state.changed', (value) => {
    state.value = value
  })
  const canPair = computed(
    () =>
      state.value === 'authorization-required' &&
      /^\d{6}$/.test(pairingCode.value) &&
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
        void MessagePlugin.warning('客户端要求配对码，请输入六位配对码后配对')
      } else {
        void MessagePlugin.error(errorMessage(error))
      }
    } finally {
      busy.value = false
    }
  }

  async function connect() {
    if (disposed || connecting.value) {
      return
    }
    const revision = dialogRevision
    connecting.value = true
    connectionHint.value = ''
    try {
      await client.connect()
    } catch (error) {
      if (revision !== dialogRevision) {
        return
      }
      if (
        error instanceof PrintClientError &&
        error.code === 'PAIRING_CODE_REQUIRED'
      ) {
        connectionHint.value =
          '请在桌面客户端的“网页配对”中生成六位配对码并输入。'
      } else if (client.state !== 'reconnecting') {
        connectionHint.value = errorMessage(error)
      }
    } finally {
      connecting.value = false
      if (visible.value && revision !== dialogRevision) {
        void connect()
      }
    }
  }
  async function pair() {
    if (!canPair.value) {
      return
    }
    await run(async () => {
      await client.pair(pairingCode.value)
      pairingCode.value = ''
      void MessagePlugin.success('配对成功')
    })
  }
  watch(
    visible,
    (open) => {
      dialogRevision++
      if (!open) {
        pairingCode.value = ''
        client.disconnect()
        return
      }
      void connect()
    },
    { immediate: true },
  )
  watch(state, (next, previous) => {
    if (
      visible.value &&
      previous === 'reconnecting' &&
      next === 'authorization-required'
    ) {
      void connect()
    }
  })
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
