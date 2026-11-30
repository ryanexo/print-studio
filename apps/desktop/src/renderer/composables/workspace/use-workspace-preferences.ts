import { onBeforeUnmount, ref } from 'vue'

import type { DesktopApi } from '../../../shared/contracts'
import type {
  DesktopThemeMode,
  GeneralPreferenceChange,
  GeneralPreferences,
  PrintPreferences,
} from '../../../shared/preferences'

import { useHostSnapshot } from './use-host-snapshot'

/** 串行提交同类偏好；单次失败传给调用方，不阻断后续修改。 */
function createPreferenceUpdates() {
  let pending = Promise.resolve()
  return {
    enqueue(apply: () => Promise<void>): Promise<void> {
      const update = pending.then(apply)
      pending = update.catch(() => {
        /* 失败由发起方显示。 */
      })
      return update
    },
    settled: () => pending,
  }
}

/** 读取和保存常规、打印及主题偏好。 */
export function useWorkspacePreferences(
  desktop: Pick<
    DesktopApi,
    | 'getGeneralPreferences'
    | 'getPrintPreferences'
    | 'getTheme'
    | 'onThemeChanged'
    | 'setGeneralPreferences'
    | 'setPrintPreferences'
    | 'setTheme'
  >,
  reportError: (cause: unknown) => void,
) {
  const generalSettings = ref<GeneralPreferences>()
  const printSettings = ref<PrintPreferences>()
  const printUpdates = createPreferenceUpdates()
  const generalUpdates = createPreferenceUpdates()
  let disposed = false
  const themeMode = useHostSnapshot<DesktopThemeMode | undefined>({
    initial: undefined,
    read: () => desktop.getTheme(),
    reportError,
    subscribe: (listener) => desktop.onThemeChanged(listener),
  })

  async function loadPrintSettings(): Promise<void> {
    const settings = await desktop.getPrintPreferences()
    if (!disposed) {
      printSettings.value = settings
    }
  }

  /** 按字段提交并串行应用变更，避免连续编辑互相覆盖。 */
  function savePrintSettings(patch: Partial<PrintPreferences>): Promise<void> {
    return printUpdates.enqueue(async () => {
      if (printSettings.value) {
        const settings = await desktop.setPrintPreferences({
          ...printSettings.value,
          ...patch,
        })
        if (!disposed) {
          printSettings.value = settings
        }
      }
    })
  }

  /** 从主进程读取当前常规设置。 */
  async function loadGeneralSettings(): Promise<void> {
    const settings = await desktop.getGeneralPreferences()
    if (!disposed) {
      generalSettings.value = settings
    }
  }

  /** 串行应用修改，只在宿主确认后更新当前偏好。 */
  function saveGeneralSettings(change: GeneralPreferenceChange): Promise<void> {
    return generalUpdates.enqueue(async () => {
      const settings = await desktop.setGeneralPreferences(change)
      if (!disposed) {
        generalSettings.value = settings
      }
    })
  }

  onBeforeUnmount(() => {
    disposed = true
  })

  return {
    generalSettings,
    loadGeneralSettings,
    loadPrintSettings,
    printSettings,
    saveGeneralSettings,
    savePrintSettings,
    setTheme: desktop.setTheme,
    themeMode,
    waitForGeneralSettings: generalUpdates.settled,
  }
}
