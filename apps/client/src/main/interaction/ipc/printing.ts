import type { createJobQueue } from '../../core/queue'
import type { createElectronExecutor } from '../../infrastructure/executor/electron-executor'
import type { createPrinterSelection } from '../../services/printer-selection'
import type { DesktopIpcScope } from '../ipc-manager'

const OWNER = 'desktop'

/** 注册工作区打印任务和打印机操作。 */
export function registerPrintingIpc(
  { handle }: DesktopIpcScope,
  options: {
    executor: Pick<ReturnType<typeof createElectronExecutor>, 'listPrinters'>
    printerSelection: Pick<
      ReturnType<typeof createPrinterSelection>,
      'complete' | 'current'
    >
    queue: Pick<
      ReturnType<typeof createJobQueue>,
      'actDesktop' | 'listDesktop' | 'remove' | 'submit'
    >
  },
): void {
  const { executor, queue } = options
  handle('printers:list', (refresh) => executor.listPrinters(refresh === true))
  handle('printers:selection', options.printerSelection.current)
  handle('printers:selection:complete', (value) => {
    if (
      typeof value !== 'object' ||
      value === null ||
      !('id' in value) ||
      typeof value.id !== 'string' ||
      !('name' in value) ||
      (value.name !== null && typeof value.name !== 'string')
    ) {
      throw new Error('Invalid printer selection')
    }
    return options.printerSelection.complete(value.id, value.name)
  })
  handle('jobs:list', () => queue.listDesktop())
  handle('jobs:action', (value) => {
    if (
      typeof value !== 'object' ||
      value === null ||
      !('id' in value) ||
      typeof value.id !== 'string' ||
      !('action' in value)
    ) {
      throw new Error('Invalid job action')
    }
    const { action, id } = value
    switch (action) {
      case 'cancel':
      case 'pause':
      case 'remove':
      case 'resume':
        return queue.actDesktop(OWNER, id, action)
      case 'reprint':
      case 'retry': {
        const overrides = 'overrides' in value ? value.overrides : undefined
        if (overrides === undefined) {
          return queue.actDesktop(OWNER, id, action)
        }
        if (typeof overrides !== 'object' || overrides === null) {
          throw new Error('Invalid print overrides')
        }
        const copies = 'copies' in overrides ? overrides.copies : undefined
        const printerName =
          'printerName' in overrides ? overrides.printerName : undefined
        if (
          copies !== undefined &&
          (typeof copies !== 'number' ||
            !Number.isSafeInteger(copies) ||
            copies < 1)
        ) {
          throw new Error('Invalid copies')
        }
        if (
          printerName !== undefined &&
          (typeof printerName !== 'string' ||
            !printerName.trim() ||
            printerName.length > 512)
        ) {
          throw new Error('Invalid printer name')
        }
        return queue.actDesktop(OWNER, id, action, { copies, printerName })
      }
      default:
        throw new Error('Invalid job action')
    }
  })
  handle('jobs:remove', (id) => typeof id === 'string' && queue.remove(id))
  handle('jobs:submit', (request) => queue.submit(OWNER, request))
}
