import type { PrintLimits } from '@printstack/bridge'
import type { ServerLimits } from '@printstack/protocol'
import type { EventEmitter } from 'node:events'

import type { createJobQueue, JobRetention } from '../core/queue'
import type { SettingsStore } from '../core/settings'
import type { createDiagnosticLog } from '../infrastructure/diagnostics/log'
import type {
  createElectronExecutor,
  ElectronPreparedPrint,
} from '../infrastructure/executor/electron-executor'
import type { openJobStore } from '../infrastructure/storage/job-store'
import type { openTrustStore } from '../infrastructure/storage/trust'
import type { createDesktopWindow } from '../interaction/desktop-window'
import type { createIpcManager } from '../interaction/ipc-manager'
import type { createNotificationManager } from '../interaction/notification-manager'
import type { createPrintPreview } from '../interaction/print-preview'
import type { createDesktopTray } from '../interaction/tray'
import type { createWindowManager } from '../interaction/window-manager'
import type { manageConnection } from '../services/connection'
import type { createDesktopUpdate } from '../services/desktop-update'
import type { createGeneralPreferences } from '../services/general-preferences'
import type { createPairingApproval } from '../services/pairing-approval'
import type { createPairingCodeService } from '../services/pairing-code'
import type { createPreferenceService } from '../services/preferences'
import type { createPrinterSelection } from '../services/printer-selection'
import type { createPrinterSettings } from '../services/printer-settings'
import type { UpdateConfiguration } from './update-configuration'

/** 桌面应用启动时的队列和连接服务资源限制。 */
export interface ClientRuntimeOptions {
  limits?: {
    print?: Partial<PrintLimits>
    service?: Partial<ServerLimits>
  }
  /** 终态任务的内容与记录保留策略。 */
  retention?: Partial<JobRetention>
}

/** 桌面应用运行期间持有的服务。 */
export interface ClientServices {
  connection: Awaited<ReturnType<typeof manageConnection>>
  desktop: ReturnType<typeof createDesktopWindow>
  diagnostics: ReturnType<typeof createDiagnosticLog>
  executor: ReturnType<typeof createElectronExecutor>
  generalPreferences: ReturnType<typeof createGeneralPreferences>
  ipc: ReturnType<typeof createIpcManager>
  jobStore: ReturnType<typeof openJobStore>
  notifications: ReturnType<typeof createNotificationManager>
  pairingApproval: ReturnType<typeof createPairingApproval>
  pairingCode: ReturnType<typeof createPairingCodeService>
  preferences: ReturnType<typeof createPreferenceService>
  printerSelection: ReturnType<typeof createPrinterSelection>
  printerSettings: ReturnType<typeof createPrinterSettings>
  printPreview: ReturnType<typeof createPrintPreview<ElectronPreparedPrint>>
  queue: ReturnType<typeof createJobQueue<ElectronPreparedPrint>>
  settingsStore: SettingsStore
  tray: ReturnType<typeof createDesktopTray>
  trust: ReturnType<typeof openTrustStore>
  update: ReturnType<typeof createDesktopUpdate>
  windows: ReturnType<typeof createWindowManager>
  workspace: void
}

/** 由 Bootstrap 提供的应用路径、版本、开发来源与退出入口。 */
export interface RuntimeEnvironment {
  developmentOrigin?: string
  /** Windows 便携启动器的原始 exe 路径。 */
  portableExecutable?: string
  requestQuit(): void
  requestReset?(options: { clearLogs(): void; restart: boolean }): void
  requestUpdate?(launch: (signal: AbortSignal) => Promise<void>): void
  root: string
  /** 设置库、信任库和任务存储所在目录。 */
  storageDirectory: string
  update?: UpdateConfiguration
  userData: string
  version: string
}

/** 队列和工作区向运行时发布的领域事件。 */
export type RuntimeEvents = EventEmitter<{
  jobRetentionChanged: []
  jobsChanged: [owner: string]
  workspaceClosed: []
}>
