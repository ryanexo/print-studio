import { v7 as uuidv7 } from 'uuid'

import type { PrinterInfo, PrinterSelection } from '../../shared/contracts'

/** 一项等待工作区确认或通信会话取消的选择。 */
interface PendingSelection {
  abort: () => void
  request: PrinterSelection
  resolve: (printer: null | PrinterInfo) => void
  signal: AbortSignal
}

/** 管理网页发起的打印机选择，按顺序在桌面界面展示。 */
export function createPrinterSelection(options: {
  activate: () => void
  listPrinters: () => Promise<PrinterInfo[]>
  publish: (request: null | PrinterSelection) => void
}) {
  const pending: PendingSelection[] = []

  /** 读取队首待处理请求。 */
  function current(): null | PrinterSelection {
    return pending[0]?.request ?? null
  }

  /** 释放该请求并展示下一项选择。 */
  function finish(entry: PendingSelection, printer: null | PrinterInfo): void {
    const index = pending.indexOf(entry)
    if (index < 0) {
      return
    }
    pending.splice(index, 1)
    entry.signal.removeEventListener('abort', entry.abort)
    entry.resolve(printer)
    if (index === 0) {
      options.publish(current())
      if (current()) {
        options.activate()
      }
    }
  }

  /** 读取可选设备并为信任来源提交一次选择。 */
  async function select(
    trust: { account: string; origin: string },
    signal: AbortSignal,
    unavailableTarget?: null | string,
  ): Promise<null | PrinterInfo> {
    if (signal.aborted) {
      return null
    }
    const printers = await options.listPrinters()
    if (signal.aborted) {
      return null
    }
    return new Promise((resolve) => {
      const entry: PendingSelection = {
        abort: () => finish(entry, null),
        request: {
          account: trust.account,
          id: uuidv7(),
          origin: trust.origin,
          printers,
          unavailableTarget,
        },
        resolve,
        signal,
      }
      signal.addEventListener('abort', entry.abort, { once: true })
      pending.push(entry)
      if (pending.length === 1) {
        options.publish(entry.request)
        options.activate()
      }
    })
  }

  return {
    /** 接受队首请求的选项或取消结果。 */
    complete(id: string, name: null | string): boolean {
      const entry = pending[0]
      if (!entry || entry.request.id !== id) {
        return false
      }
      const printer =
        name === null
          ? null
          : entry.request.printers.find((item) => item.name === name)
      if (printer === undefined) {
        return false
      }
      finish(entry, printer)
      return true
    },
    current,
    select,
  }
}
