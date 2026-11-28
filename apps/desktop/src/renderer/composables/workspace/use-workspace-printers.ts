import { onBeforeUnmount, onMounted, ref } from 'vue'

import type {
  DesktopApi,
  PrinterInfo,
  PrinterSelection,
} from '@/shared/contracts'

import type { WorkspaceFeedback } from './interaction'

import { isListedPrinter } from '../../services/job-console'
import { useHostSnapshot } from './use-host-snapshot'

/** 管理系统打印机快照与宿主发起的打印机选择。 */
export function useWorkspacePrinters(
  desktop: Pick<
    DesktopApi,
    | 'completePrinterSelection'
    | 'getPrinterSelection'
    | 'listPrinters'
    | 'onPrinterSelection'
  >,
  feedback: WorkspaceFeedback,
) {
  const printers = ref<PrinterInfo[]>([])
  const selectedPrinter = ref('')
  const printersStatus = ref<'loading' | 'ready' | 'unavailable'>('loading')
  let printerVersion = 0
  let disposed = false
  const printerSelection = useHostSnapshot<null | PrinterSelection>({
    initial: null,
    read: () => desktop.getPrinterSelection(),
    reportError: feedback.reportError,
    subscribe: (listener) => desktop.onPrinterSelection(listener),
  })

  async function completePrinterSelection(name: null | string): Promise<void> {
    const request = printerSelection.value
    if (request) {
      await desktop.completePrinterSelection(request.id, name)
    }
  }

  async function refreshPrinters(
    refresh = false,
  ): Promise<PrinterInfo[] | undefined> {
    const version = ++printerVersion
    let result: PrinterInfo[]
    try {
      result = await desktop.listPrinters(refresh)
    } catch (cause) {
      if (disposed || version !== printerVersion) {
        return
      }
      printersStatus.value = 'unavailable'
      throw cause
    }
    if (disposed || version !== printerVersion) {
      return
    }
    printers.value = result
    printersStatus.value = 'ready'
    if (!result.some((printer) => printer.name === selectedPrinter.value)) {
      selectedPrinter.value = ''
    }
    return result
  }

  /** 判断已验证的系统队列快照里是否仍有目标打印机。 */
  function hasPrinter(name: string): boolean {
    return isListedPrinter(
      name,
      printers.value,
      printersStatus.value === 'ready',
    )
  }

  onMounted(() => void feedback.run(() => refreshPrinters()))
  onBeforeUnmount(() => {
    disposed = true
  })

  return {
    completePrinterSelection,
    hasPrinter,
    printers,
    printerSelection,
    printersStatus,
    refreshPrinters,
    selectedPrinter,
  }
}
