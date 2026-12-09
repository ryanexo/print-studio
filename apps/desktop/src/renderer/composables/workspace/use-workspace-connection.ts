import { onBeforeUnmount, onMounted, ref } from 'vue'

import type {
  ConnectionConfig,
  DesktopApi,
  PairingApproval,
  ServerAddressInUse,
  ServerInfo,
} from '../../../shared/contracts'
import type { InteractionDialogApi } from '../../../shared/interaction'
import type { WorkspaceFeedback, WorkspaceMessages } from './interaction'

import { trans } from '../../locales/runtime'
import { useHostSnapshot } from './use-host-snapshot'

/** 管理监听服务、连接配置与配对状态。 */
export function useWorkspaceConnection(
  desktop: Pick<
    DesktopApi,
    | 'completePairingApproval'
    | 'configure'
    | 'generateTlsCertificate'
    | 'getPairingApproval'
    | 'onPairingApproval'
    | 'onServerChanged'
    | 'reconnect'
    | 'revokeTrust'
    | 'selectTlsFile'
    | 'serverInfo'
    | 'testListener'
  >,
  options: {
    dialog: Pick<InteractionDialogApi, 'confirm'>
    feedback: WorkspaceFeedback
    message: Pick<WorkspaceMessages, 'clearError' | 'error' | 'success'>
    refreshJobs: () => Promise<boolean>
  },
) {
  const { dialog, feedback, message, refreshJobs } = options
  const { error, reportError } = feedback
  const info = ref<ServerInfo>()
  const serviceStatus = ref<'loading' | 'running' | 'unavailable'>('loading')
  const serviceIssue = ref<ServerAddressInUse['error']>()
  const savedConfig = ref<ConnectionConfig>()
  const configuring = ref(false)
  let refreshVersion = 0
  let refreshError = ''
  let serviceTransitions = 0
  let disposed = false
  let timer: ReturnType<typeof setTimeout> | undefined
  const pairingApproval = useHostSnapshot<null | PairingApproval>({
    initial: null,
    read: () => desktop.getPairingApproval(),
    reportError,
    subscribe: (listener) => desktop.onPairingApproval(listener),
  })

  async function completePairingApproval(approved: boolean): Promise<void> {
    const request = pairingApproval.value
    if (request) {
      await desktop.completePairingApproval(request.id, approved)
    }
  }

  /** 读取连接快照，忽略过期查询及监听器切换期间的通知。 */
  async function refreshConnection(): Promise<void> {
    if (disposed || serviceTransitions > 0) {
      return
    }
    const version = ++refreshVersion
    const nextInfo = await desktop.serverInfo().then(
      (value) => {
        return { status: 'fulfilled' as const, value }
      },
      (reason: unknown) => {
        return { reason, status: 'rejected' as const }
      },
    )
    if (disposed || version !== refreshVersion) {
      return
    }
    if (nextInfo.status === 'fulfilled') {
      if (!savedConfig.value) {
        savedConfig.value = nextInfo.value.config
      }
      if ('error' in nextInfo.value) {
        info.value = undefined
        serviceStatus.value = 'unavailable'
        serviceIssue.value = nextInfo.value.error
      } else {
        info.value = nextInfo.value
        serviceStatus.value = 'running'
        serviceIssue.value = undefined
      }
      if (refreshError && error.value === refreshError) {
        message.clearError()
      }
      refreshError = ''
      return
    }
    info.value = undefined
    serviceStatus.value = 'unavailable'
    serviceIssue.value = undefined
    reportError(nextInfo.reason)
    refreshError = error.value
  }

  /** 并行更新工作区的连接与任务快照。 */
  async function refresh(): Promise<void> {
    await Promise.all([refreshConnection(), refreshJobs()])
  }

  /** 确认撤销后刷新授权快照，并反馈执行结果。 */
  async function revokeTrust(id: string): Promise<void> {
    const trust = info.value?.trusts.find((record) => record.id === id)
    if (
      !trust ||
      !(await dialog.confirm({
        confirmLabel: trans('client.connection.revoke'),
        message: trans('client.connection.revokeMessage', {
          origin: trust.origin,
        }),
        title: trans('client.connection.revokeTitle'),
      }))
    ) {
      return
    }
    await desktop.revokeTrust(id)
    await refreshConnection()
    await message.success(trans('client.connection.revoked'))
  }

  function scheduleRefresh(): void {
    if (disposed) {
      return
    }
    timer = setTimeout(() => {
      void refresh().finally(scheduleRefresh)
    }, 5000)
  }

  function markServiceLoading(): void {
    serviceTransitions++
    refreshVersion++
    info.value = undefined
    serviceStatus.value = 'loading'
    serviceIssue.value = undefined
  }

  async function finishServiceTransition(): Promise<void> {
    serviceTransitions--
    if (serviceTransitions === 0) {
      await refreshConnection()
    }
  }

  /** 应用连接配置并刷新运行状态，成功后提示。 */
  async function configure(config: ConnectionConfig): Promise<boolean> {
    const result = await updateConfiguration(() => desktop.configure(config))
    if (result) {
      await message.success(trans('client.configuration.saved'))
    }
    return Boolean(result)
  }

  /** 在主进程应用新配置期间保留旧配置，结束后刷新连接快照。 */
  async function updateConfiguration(
    update: () => Promise<null | ServerInfo>,
  ): Promise<null | ServerInfo> {
    if (configuring.value) {
      return null
    }
    configuring.value = true
    markServiceLoading()
    try {
      const result = await update().catch(() => null)
      if (result) {
        savedConfig.value = result.config
      }
      return result
    } finally {
      try {
        await finishServiceTransition()
      } finally {
        configuring.value = false
      }
    }
  }

  /** 重新连接监听服务并刷新状态，调用方决定是否切换页面。 */
  async function reconnectService(): Promise<void> {
    markServiceLoading()
    try {
      await desktop.reconnect()
    } catch {
      await message.error(trans('client.connection.reconnectFailed'))
    } finally {
      await finishServiceTransition()
    }
  }

  const offServerChanged = desktop.onServerChanged(
    () => void refreshConnection(),
  )
  onMounted(() => void refresh().finally(scheduleRefresh))
  onBeforeUnmount(() => {
    disposed = true
    clearTimeout(timer)
    offServerChanged()
  })

  return {
    completePairingApproval,
    configure,
    configuring,
    generateTlsCertificate: () =>
      updateConfiguration(desktop.generateTlsCertificate),
    info,
    pairingApproval,
    reconnectService,
    refresh,
    revokeTrust,
    savedConfig,
    selectTlsFile: desktop.selectTlsFile,
    serviceIssue,
    serviceStatus,
    testListener: desktop.testListener,
  }
}
