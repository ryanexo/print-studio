import type { PrinterInfo } from '../../shared/contracts'
import type { PrinterSettings, SilentPrinterPolicy } from '../../shared/preferences'
import type {
  SettingsRepository,
  StoredPrinterSettings,
} from '../core/settings'

import { isPrinterName, isSilentPrinterPolicy } from '../../shared/preferences'

/** 管理客户端的默认设备、静默打印策略和最近一次成功提交的设备。 */
export function createPrinterSettings(options: {
  listPrinters(refresh?: boolean): Promise<PrinterInfo[]>
  store: SettingsRepository<StoredPrinterSettings>
}) {
  let stored = options.store.load()

  /** 保存成功后再更新用于选机的快照。 */
  function save(patch: StoredPrinterSettings): void {
    const next = { ...stored, ...patch }
    options.store.save(next)
    stored = next
  }

  /** 尚未设置默认打印机时，保存已识别的系统默认项。 */
  function resolveDefault(printers: readonly PrinterInfo[]): null | string {
    if (stored.defaultPrinter == null) {
      const systemDefaults = printers.filter((printer) => printer.isDefault)
      const systemDefault = systemDefaults[0]
      if (systemDefaults.length === 1 && systemDefault) {
        save({ defaultPrinter: systemDefault.name })
      }
    }
    return stored.defaultPrinter ?? null
  }

  /** 枚举设备，并在客户端缺少默认项时尝试补录。 */
  async function listPrinters(refresh = false): Promise<PrinterInfo[]> {
    const printers = await options.listPrinters(refresh)
    resolveDefault(printers)
    return printers
  }

  /** 启动时为尚未设置默认项的客户端尝试补录。 */
  async function initialize(): Promise<void> {
    if (stored.defaultPrinter == null) {
      await listPrinters()
    }
  }

  /** 读取工作区可编辑的打印机设置。 */
  function current(): PrinterSettings {
    return {
      defaultPrinter: stored.defaultPrinter ?? null,
      silentPrinter: { ...silentPolicy() },
    }
  }

  /** 返回当前静默打印设备策略。 */
  function silentPolicy(): SilentPrinterPolicy {
    return stored.silentPrinter ?? { mode: 'default' }
  }

  /** 校验请求和系统队列，再应用打印机设置。 */
  async function set(change: unknown): Promise<PrinterSettings> {
    if (
      typeof change !== 'object' ||
      change === null ||
      !('kind' in change) ||
      !('value' in change)
    ) {
      throw new Error('无效的打印机设置')
    }
    const { kind, value } = change
    if (kind === 'defaultPrinter' && isPrinterName(value)) {
      await requirePrinter(value)
      save({ defaultPrinter: value })
    } else if (kind === 'silentPrinter' && isSilentPrinterPolicy(value)) {
      if (value.mode === 'specified') {
        await requirePrinter(value.printerName)
        save({
          silentPrinter: { mode: value.mode, printerName: value.printerName },
        })
      } else {
        save({ silentPrinter: { mode: value.mode } })
      }
    } else {
      throw new Error('无效的打印机设置')
    }
    return current()
  }

  /** 写入设置前确认目标仍是系统中的打印队列。 */
  async function requirePrinter(name: string): Promise<void> {
    const printers = await options.listPrinters(true)
    if (!printers.some((printer) => printer.name === name)) {
      throw new Error('所选打印机不可用')
    }
  }

  return {
    current,
    initialize,
    listPrinters,
    /** 仅在系统打印队列确认提交后记录设备。 */
    recordSubmission(name: string): void {
      if (stored.lastPrinter !== name) {
        save({ lastPrinter: name })
      }
    },
    resolveDefault,
    set,
    /** 为没有显式设备的静默请求返回已配置的目标。 */
    silentTarget(): null | string {
      const policy = silentPolicy()
      if (policy.mode === 'specified') {
        return policy.printerName
      }
      if (policy.mode === 'last' && stored.lastPrinter !== undefined) {
        return stored.lastPrinter
      }
      return stored.defaultPrinter ?? null
    },
  }
}
