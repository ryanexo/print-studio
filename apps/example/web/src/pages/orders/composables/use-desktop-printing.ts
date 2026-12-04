import type { PrintClientState } from '@printstack/bridge'
import type { PrintDocument } from '@printstack/print-studio/core'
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

/** 管理桌面会话、配对、打印机与当前对话框内提交的任务。 */
export function useDesktopPrinting(
  visible: Ref<boolean>,
  canOutput: Readonly<Ref<boolean>>,
  readOutput: () => { document: PrintDocument; input: Record<string, unknown> },
) {
  const busy = ref(false)
  const pairingCode = ref('')
  const printerId = ref('')
  const lastJob = ref('')
  const state = ref<PrintClientState>('disconnected')
  const connecting = ref(false)
  const connectionHint = ref('')
  const printers = ref<
    Awaited<
      ReturnType<ReturnType<typeof createPrintClient>['printers']['list']>
    >
  >([])
  const client = createPrintClient({ account: '生产订单工作台' })
  let sessionRevision = 0
  const offState = client.on('state.changed', (value) => {
    sessionRevision++
    state.value = value
    if (value !== 'ready') {
      printers.value = []
      printerId.value = ''
    }
  })

  const canPair = computed(
    () =>
      state.value === 'authorization-required' &&
      /^\d{6}$/.test(pairingCode.value) &&
      !connecting.value &&
      !busy.value,
  )
  const canDesktopPrint = computed(
    () => canOutput.value && state.value === 'ready' && !busy.value,
  )
  const stateLabel = computed(() => stateLabels[state.value])
  let dialogRevision = 0
  let disposed = false
  let jobWait: AbortController | undefined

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
  async function listPrinters() {
    if (state.value !== 'ready') {
      return
    }
    await run(async () => {
      const revision = sessionRevision
      const loaded = await client.printers.list()
      if (revision !== sessionRevision) {
        return
      }
      printers.value = loaded
      void MessagePlugin.success(`获取到 ${loaded.length} 台打印机`)
    })
  }
  async function desktop(mode: 'preview' | 'silent') {
    if (!canOutput.value || state.value !== 'ready') {
      return
    }
    await run(async () => {
      const revision = dialogRevision
      const job = await client.print({
        ...readOutput(),
        options: { mode },
        printerId: printerId.value || undefined,
      })
      void MessagePlugin.success('打印任务已提交到客户端')
      if (revision !== dialogRevision || !visible.value) {
        return
      }
      lastJob.value = `任务 ${job.sequence}：${job.status}`
      const controller = new AbortController()
      jobWait = controller
      try {
        const result = await client.jobs.wait(job.id, {
          signal: controller.signal,
        })
        if (revision !== dialogRevision) {
          return
        }
        lastJob.value = `任务 ${result.sequence}：${result.status}${result.error ? ` · ${result.error}` : ''}`
      } catch (error) {
        if (revision === dialogRevision && !controller.signal.aborted) {
          lastJob.value += `；查询结果失败：${errorMessage(error)}，请在客户端确认任务状态`
        }
      } finally {
        if (jobWait === controller) {
          jobWait = undefined
        }
      }
    })
  }

  watch(visible, (open) => {
    dialogRevision++
    if (!open) {
      jobWait?.abort()
      pairingCode.value = ''
      client.disconnect()
      return
    }
    lastJob.value = ''
    void connect()
  })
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
    jobWait?.abort()
    offState()
    client.dispose()
  })
  return {
    busy,
    canDesktopPrint,
    canPair,
    connect,
    connecting,
    connectionHint,
    desktop,
    lastJob,
    listPrinters,
    pair,
    pairingCode,
    printerId,
    printers,
    state,
    stateLabel,
  }
}
