import { randomUUID } from 'node:crypto'

import type { PrinterInfo, PrinterSelection } from '../../shared/contracts'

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

  function current(): null | PrinterSelection {
    return pending[0]?.request ?? null
  }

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

  async function select(
    trust: { account: string; origin: string },
    signal: AbortSignal,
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
        request: { ...trust, id: randomUUID(), printers },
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
