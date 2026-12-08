import type { createJobQueue } from '../../core/queue'
import type { createDiagnosticLog } from '../../infrastructure/diagnostics/log'
import type { ElectronPreparedPrint } from '../../infrastructure/executor/electron-executor'
import type { createClientDataActions } from '../../services/client-data'
import type { manageConnection } from '../../services/connection'
import type { createDesktopUpdate } from '../../services/desktop-update'
import type { createGeneralPreferences } from '../../services/general-preferences'
import type { createPairingApproval } from '../../services/pairing-approval'
import type { createPreferenceService } from '../../services/preferences'
import type { createPrinterSelection } from '../../services/printer-selection'
import type { createPrinterSettings } from '../../services/printer-settings'
import type { createDesktopWindow } from '../desktop-window'
import type { createIpcManager } from '../ipc-manager'
import type { createNotificationManager } from '../notification-manager'
import type { createPrintPreview } from '../print-preview'
import type { createWindowManager } from '../window-manager'

import { registerConnectionIpc } from './connection'
import { registerPreferenceIpc } from './preferences'
import { registerPrintingIpc } from './printing'
import { registerSystemIpc } from './system'
import { registerUpdateIpc } from './update'
import { registerWindowIpc } from './windows'

/** 将受限的桌面宿主操作绑定到主窗口的 IPC 请求。 */
export function registerDesktopIpc(options: {
  connection: Awaited<ReturnType<typeof manageConnection>>
  data: ReturnType<typeof createClientDataActions>
  desktop: ReturnType<typeof createDesktopWindow>
  diagnostics: ReturnType<typeof createDiagnosticLog>
  generalPreferences: ReturnType<typeof createGeneralPreferences>
  ipc: ReturnType<typeof createIpcManager>
  notifications: ReturnType<typeof createNotificationManager>
  pairingApproval: ReturnType<typeof createPairingApproval>
  preferences: ReturnType<typeof createPreferenceService>
  printerSelection: ReturnType<typeof createPrinterSelection>
  printerSettings: ReturnType<typeof createPrinterSettings>
  printPreview: ReturnType<typeof createPrintPreview<ElectronPreparedPrint>>
  queue: ReturnType<typeof createJobQueue<ElectronPreparedPrint>>
  update: ReturnType<typeof createDesktopUpdate>
  windows: ReturnType<typeof createWindowManager>
}): void {
  const { desktop, ipc, windows } = options
  const senderUrl = windows.getBuiltinPageUrl('workspace')
  const scope = ipc.scope(() => {
    return { url: senderUrl, window: desktop.get() }
  })
  registerConnectionIpc(scope, options)
  registerPreferenceIpc(scope, options)
  const openPrint = registerPrintingIpc(scope, options)
  ipc.handlePage(
    'print:open-page',
    (event) => windows.getPageSender(event.sender, event.senderFrame),
    (id, value) => openPrint(value, id),
  )
  registerSystemIpc(scope, options)
  registerUpdateIpc(scope, options.update)
  registerWindowIpc(scope, options)
}
