import type { PrintDocument } from '@printstack/print-studio'
import type { Ref } from 'vue'

import { MessagePlugin } from 'tdesign-vue-next'
import { computed, onBeforeUnmount, ref, watch } from 'vue'

import { extractErrorMessage as errorMessage } from '@/core/errors'
import { useDesktopConnection } from '@/pages/printing/composables/use-desktop-connection'

/** 管理桌面会话、配对、打印机与当前对话框内提交的任务。 */
export function useDesktopPrinting(
  visible: Ref<boolean>,
  canOutput: Readonly<Ref<boolean>>,
  readOutput: () => { document: PrintDocument; input: Record<string, unknown> },
) {
  const {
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
  } = useDesktopConnection(visible)
  const printerId = ref('')
  const lastJob = ref('')
  const printers = ref<Awaited<ReturnType<typeof client.printers.list>>>([])
  let sessionRevision = 0
  watch(
    state,
    (value) => {
      sessionRevision++
      if (value !== 'ready') {
        printers.value = []
        printerId.value = ''
      }
    },
    { flush: 'sync' },
  )

  const canDesktopPrint = computed(
    () => canOutput.value && state.value === 'ready' && !busy.value,
  )
  let dialogRevision = 0
  let jobWait: AbortController | undefined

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
    if (open) {
      lastJob.value = ''
    } else {
      jobWait?.abort()
    }
  })
  onBeforeUnmount(() => {
    dialogRevision++
    jobWait?.abort()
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
