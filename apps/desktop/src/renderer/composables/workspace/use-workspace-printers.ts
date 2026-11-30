import { onBeforeUnmount, onMounted, ref } from 'vue'

import type {
  DesktopApi,
  PrinterInfo,
  PrinterSelection,
} from '../../../shared/contracts'
import type {
  PrinterSettings,
  PrinterSettingsChange,
} from '../../../shared/preferences'
import type { WorkspaceFeedback } from './interaction'

import { isListedPrinter } from '../../services/job-console'
import { useHostSnapshot } from './use-host-snapshot'

/** 管理系统打印机快照与宿主发起的打印机选择。 */
export function useWorkspacePrinters(
  desktop: Pick<
    DesktopApi,
    | 'completePrinterSelection'
    | 'getPrinterSelection'
    | 'getPrinterSettings'
    | 'listPrinters'
    | 'onPrinterSelection'
    | 'setPrinterSettings'
  >,
  feedback: WorkspaceFeedback,
) {
  const printers = ref<PrinterInfo[]>([])
  const selectedPrinter = ref('')
  const printerSettings = ref<PrinterSettings>()
  const printerSettingsPending = ref(false)
  const printersStatus = ref<'loading' | 'ready' | 'unavailable'>('loading')
  let printerVersion = 0
  let settingsVersion = 0
  let disposed = false
  const printerSelection = useHostSnapshot<null | PrinterSelection>({
    initial: null,
    read: () => desktop.getPrinterSelection(),
    reportError: feedback.reportError,
    subscribe: (listener) => desktop.onPrinterSelection(listener),
  })

  /** 回复当前宿主选机请求，传入 null 取消。 */
  async function completePrinterSelection(name: null | string): Promise<void> {
    const request = printerSelection.value
    if (request) {
      await desktop.completePrinterSelection(request.id, name)
    }
  }

  /** 刷新系统设备快照，并同步枚举后可能补录的默认打印机。 */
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
    if (!printerSettings.value?.defaultPrinter) {
      try {
        await loadPrinterSettings()
      } catch (cause) {
        if (!disposed && version === printerVersion) {
          feedback.reportError(cause)
        }
      }
    }
    if (!disposed && version === printerVersion) {
      return result
    }
  }

  /** 读取已生效的打印机设置。 */
  async function loadPrinterSettings(): Promise<void> {
    const version = ++settingsVersion
    const settings = await desktop.getPrinterSettings()
    if (!disposed && version === settingsVersion) {
      printerSettings.value = settings
    }
  }

  /** 保存单项设置并同步主进程返回的快照。 */
  async function savePrinterSettings(
    change: PrinterSettingsChange,
  ): Promise<void> {
    if (printerSettingsPending.value) {
      return
    }
    printerSettingsPending.value = true
    try {
      const settings = await desktop.setPrinterSettings(change)
      if (!disposed) {
        settingsVersion++
        printerSettings.value = settings
      }
    } finally {
      printerSettingsPending.value = false
    }
  }

  /** 判断已验证的系统队列快照里是否仍有目标打印机。 */
  function hasPrinter(name: string): boolean {
    return isListedPrinter(
      name,
      printers.value,
      printersStatus.value === 'ready',
    )
  }

  onMounted(() => {
    void feedback.run(() => refreshPrinters())
  })
  onBeforeUnmount(() => {
    disposed = true
  })

  return {
    completePrinterSelection,
    hasPrinter,
    loadPrinterSettings,
    printers,
    printerSelection,
    printerSettings,
    printerSettingsPending,
    printersStatus,
    refreshPrinters,
    savePrinterSettings,
    selectedPrinter,
  }
}
