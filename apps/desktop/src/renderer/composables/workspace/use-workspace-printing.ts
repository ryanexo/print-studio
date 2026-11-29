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
  desktop: Pick<DesktopApi, 'pathForFile' | 'print' | 'submit'>,
  printers: Pick<
    ReturnType<typeof useWorkspacePrinters>,
    'hasPrinter' | 'selectedPrinter'
  >,
  refreshJobs: () => Promise<boolean>,
) {
  const quickPrintOpening = ref(false)
  const quickPrintSubmittedId = ref('')
  let disposed = false

  /** 使用默认打印参数向已验证的当前打印机静默提交测试页。 */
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
        options: { mode: 'silent' },
        printerName,
      }),
    )
  }

  /** 使用通用打印窗口提交模板和业务数据。 */
  async function printTemplate(
    document: NonNullable<PrintRequest['document']>,
    input: Record<string, unknown>,
  ) {
    const job = await desktop.print(document, input)
    if (job && !disposed) {
      quickPrintSubmittedId.value = job.id
      void refreshJobs()
    }
    return job
  }

  onBeforeUnmount(() => {
    disposed = true
  })

  return {
    pathForFile: (file: File) => desktop.pathForFile(file),
    printTemplate,
    quickPrintOpening,
    quickPrintSubmittedId,
    submitTestPage,
  }
}
