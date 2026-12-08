import type { DesktopApi } from '../../shared/contracts'
import type { InteractionDialogApi } from '../../shared/interaction'
import type { WorkspaceMessages } from './workspace/interaction'

import { createWorkspaceFeedback } from './workspace/interaction'
import { useWorkspaceConnection } from './workspace/use-workspace-connection'
import { useWorkspaceJobs } from './workspace/use-workspace-jobs'
import { useWorkspaceLogs } from './workspace/use-workspace-logs'
import { useWorkspaceNavigation } from './workspace/use-workspace-navigation'
import { useWorkspacePreferences } from './workspace/use-workspace-preferences'
import { useWorkspacePrinters } from './workspace/use-workspace-printers'
import { useWorkspacePrinting } from './workspace/use-workspace-printing'
import { useWorkspaceUpdate } from './workspace/use-workspace-update'

/** 装配工作区能力；状态、订阅和操作由各领域模块持有。 */
export function useDesktopWorkspace(
  desktop: DesktopApi,
  interaction: {
    dialog: Pick<InteractionDialogApi, 'alert' | 'confirm' | 'dismiss' | 'open'>
    message: WorkspaceMessages
  },
) {
  const { dialog, message } = interaction
  const feedback = createWorkspaceFeedback(message)
  const printerState = useWorkspacePrinters(desktop, feedback)
  const { hasPrinter: _hasPrinter, ...printers } = printerState
  const jobs = useWorkspaceJobs(desktop, {
    dialog,
    feedback,
    message,
    printers: printerState,
  })
  const connection = useWorkspaceConnection(desktop, {
    dialog,
    feedback,
    message,
    refreshJobs: jobs.refreshJobs,
  })
  const { waitForGeneralSettings, ...preferences } = useWorkspacePreferences(
    desktop,
    feedback.reportError,
  )
  const logs = useWorkspaceLogs(desktop, waitForGeneralSettings, feedback)
  const { submitTestPage, ...printing } = useWorkspacePrinting(
    desktop,
    printerState,
    jobs.refreshJobs,
  )
  const navigation = useWorkspaceNavigation({
    createPairing: () => desktop.createPairing(),
    reconnectService: connection.reconnectService,
    refresh: connection.refresh,
    refreshLogs: logs.refreshLogs,
    refreshPrinters: printers.refreshPrinters,
    requestedJobId: jobs.requestedJobId,
    submitTestPage,
  })

  const update = useWorkspaceUpdate({
    dialog,
    feedback,
    message,
    updates: desktop.updates,
  })

  return {
    ...connection,
    ...jobs,
    ...logs,
    ...navigation,
    ...preferences,
    ...printers,
    ...printing,
    ...update,
    clearJobHistory: desktop.clearJobHistory,
    error: feedback.error,
    resetData: desktop.resetData,
    run: feedback.run,
  }
}
