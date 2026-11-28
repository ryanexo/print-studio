import { onBeforeUnmount, onMounted, ref } from 'vue'

import type {
  ConnectionConfig,
  DesktopApi,
  PairingApproval,
  ServerInfo,
} from '@/shared/contracts'
import type { InteractionDialogApi } from '@/shared/interaction'

import type { WorkspaceFeedback, WorkspaceMessages } from './interaction'

import { trans } from '../../locales/runtime'
import { useHostSnapshot } from './use-host-snapshot'

/** 管理监听服务、连接配置与配对状态。 */
export function useWorkspaceConnection(
  desktop: Pick<
    DesktopApi,
    | 'completePairingApproval'
    | 'configure'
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
    message: Pick<WorkspaceMessages, 'clearError' | 'success'>
    refreshJobs: () => Promise<boolean>
  },
) {
  const { dialog, feedback, message, refreshJobs } = options
  const { error, reportError } = feedback
  const info = ref<ServerInfo>()
  const serviceStatus = ref<'loading' | 'running' | 'unavailable'>('loading')
  const savedConfig = ref<ConnectionConfig>()
  const originInput = ref('')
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

  async function refresh(): Promise<void> {
    if (disposed || serviceTransitions > 0) {
      return
    }
    const version = ++refreshVersion
    const [nextInfo, jobReadOk] = await Promise.all([
      desktop.serverInfo().then(
        (value) => {
          return { status: 'fulfilled' as const, value }
        },
        (reason: unknown) => {
          return { reason, status: 'rejected' as const }
        },
      ),
      refreshJobs(),
    ])
    if (disposed || version !== refreshVersion) {
      return
    }
    if (nextInfo.status === 'fulfilled') {
      info.value = nextInfo.value
      serviceStatus.value = 'running'
      if (!savedConfig.value) {
        savedConfig.value = nextInfo.value.config
      }
    } else {
      info.value = undefined
      serviceStatus.value = 'unavailable'
      reportError(nextInfo.reason)
      refreshError = error.value
    }
    if (jobReadOk && nextInfo.status === 'fulfilled') {
      if (refreshError && error.value === refreshError) {
        message.clearError()
      }
      refreshError = ''
    }
  }

  /** 只更新任务快照，保留工作区其余状态。 */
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
    await refresh()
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
  }

  async function finishServiceTransition(): Promise<void> {
    serviceTransitions--
    if (serviceTransitions === 0) {
      await refresh()
    }
  }

  /** 应用连接配置并刷新运行状态，成功后提示。 */
  async function configure(config: ConnectionConfig): Promise<boolean> {
    if (configuring.value) {
      return false
    }
    configuring.value = true
    markServiceLoading()
    let result: null | ServerInfo
    try {
      result = await desktop.configure(config).catch(() => null)
      if (result) {
        savedConfig.value = result.config
      }
    } finally {
      try {
        await finishServiceTransition()
      } finally {
        configuring.value = false
      }
    }
    if (result) {
      await message.success(trans('client.configuration.saved'))
      return true
    }
    return false
  }

  /** 重新连接监听服务并刷新状态，调用方决定是否切换页面。 */
  async function reconnectService(): Promise<void> {
    markServiceLoading()
    try {
      await desktop.reconnect()
    } finally {
      await finishServiceTransition()
    }
  }

  const offServerChanged = desktop.onServerChanged(() => void refresh())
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
    info,
    originInput,
    pairingApproval,
    reconnectService,
    refresh,
    revokeTrust,
    savedConfig,
    selectTlsFile: desktop.selectTlsFile,
    serviceStatus,
    testListener: desktop.testListener,
  }
}
