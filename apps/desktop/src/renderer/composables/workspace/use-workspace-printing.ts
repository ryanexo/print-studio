import type { PrintRequest } from '@printstack/bridge'

import { parsePrintRequest } from '@printstack/bridge'
import { createDesigner } from '@printstack/print-studio'
import { v7 as uuidv7 } from 'uuid'
import { onBeforeUnmount, ref } from 'vue'

import type { DesktopApi } from '../../../shared/contracts'
import type { useWorkspacePrinters } from './use-workspace-printers'

import { trans } from '../../locales/runtime'

/** 创建系统打印测试页。 */
function createTestDocument() {
  const studio = createDesigner({ storage: false })
  try {
    studio.document.rename(trans('client.printers.testDocument'))
    studio.page.active.update({ name: trans('client.printers.testPage') })
    studio.page.active.elements.add({
      height: 20,
      name: trans('client.printers.testPage'),
      props: { fontSize: 18, text: trans('client.printers.testContent') },
      type: 'text',
      width: 170,
      x: 20,
      y: 25,
    })
    return studio.document.data
  } finally {
    studio.dispose()
  }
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
