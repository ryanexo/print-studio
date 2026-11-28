import type { PrintRequest } from '@printstack/print-client/contracts'

import { parsePrintRequest } from '@printstack/print-client/contracts'
import {
  createBuiltinElementRegistry,
  createElement,
  createPage,
  createSeedDocument,
} from '@printstack/print-studio/core'
import { v7 as uuidv7 } from 'uuid'
import { onBeforeUnmount, ref } from 'vue'

import type { DesktopApi } from '@/shared/contracts'

import type { useWorkspacePrinters } from './use-workspace-printers'

import { trans } from '../../locales/runtime'

/** 创建系统打印测试页。 */
function createTestDocument() {
  const document = createSeedDocument()
  document.name = trans('client.printers.testDocument')
  const page = createPage(210, 297, trans('client.printers.testPage'))
  page.elements.push(
    createElement(
      'text',
      {
        height: 20,
        name: trans('client.printers.testPage'),
        props: { fontSize: 18, text: trans('client.printers.testContent') },
        width: 170,
        x: 20,
        y: 25,
      },
      createBuiltinElementRegistry(),
    ),
  )
  document.pages = [page]
  return document
}

/** 校验打印机并提交本地任务，同时跟踪快速打印提交结果。 */
export function useWorkspacePrinting(
  desktop: Pick<
    DesktopApi,
    'discardPrintPreview' | 'preparePrint' | 'submit' | 'submitPrintPreview'
  >,
  printers: Pick<
    ReturnType<typeof useWorkspacePrinters>,
    'hasPrinter' | 'refreshPrinters' | 'selectedPrinter'
  >,
  refreshJobs: () => Promise<boolean>,
) {
  const quickPrintOpening = ref(false)
  const quickPrintSubmittedId = ref('')
  let disposed = false

  /** 使用已验证的当前打印机提交测试页。 */
  async function submitTestPage(): Promise<void> {
    const printerName = printers.selectedPrinter.value
    if (!printers.hasPrinter(printerName)) {
      throw new Error(trans('client.printers.select'))
    }
    await desktop.submit(
      parsePrintRequest({
        copies: 1,
        document: createTestDocument(),
        idempotencyKey: uuidv7(),
        input: {},
        printerName,
      }),
    )
  }

  /** 复核打印机后提交本地模板任务；成功入队不代表已经出纸。 */
  async function submitQuickPrint(request: PrintRequest, previewId?: string) {
    const { printerName } = request
    await printers.refreshPrinters(true)
    if (disposed || !printers.hasPrinter(printerName)) {
      throw new Error(trans('client.jobs.printersUnavailable'))
    }
    const job = await (previewId
      ? desktop.submitPrintPreview(previewId)
      : desktop.submit(request))
    quickPrintSubmittedId.value = job.id
    void refreshJobs()
    return job
  }

  onBeforeUnmount(() => {
    disposed = true
  })

  return {
    discardPrintPreview: (id: string) => desktop.discardPrintPreview(id),
    preparePrint: (request: PrintRequest) => desktop.preparePrint(request),
    quickPrintOpening,
    quickPrintSubmittedId,
    submitQuickPrint,
    submitTestPage,
  }
}
