import type { createDiagnosticLog } from '../../infrastructure/diagnostics/log'
import type { manageConnection } from '../../services/connection'
import type { createPairingApproval } from '../../services/pairing-approval'
import type { createDesktopWindow } from '../desktop-window'
import type { DesktopIpcScope } from '../ipc-manager'

/** 注册连接配置、配对与信任管理请求。 */
export function registerConnectionIpc(
  { handle }: DesktopIpcScope,
  options: {
    connection: Awaited<ReturnType<typeof manageConnection>>
    desktop: Pick<ReturnType<typeof createDesktopWindow>, 'selectTlsFile'>
    diagnostics: Pick<ReturnType<typeof createDiagnosticLog>, 'record'>
    pairingApproval: Pick<
      ReturnType<typeof createPairingApproval>,
      'complete' | 'current'
    >
  },
): void {
  const { connection, diagnostics } = options
  handle('server:info', connection.info)
  handle('server:test-listener', connection.testListener)
  handle('server:configure', async (value) => {
    try {
      return await connection.configure(value)
    } catch (error) {
      diagnostics.record(`保存连接配置失败：${String(error)}`)
      return null
    }
  })
  handle('server:reconnect', connection.reconnect)
  handle('server:generate-tls-certificate', async () => {
    try {
      return await connection.generateTlsCertificate()
    } catch (error) {
      diagnostics.record(`生成或应用 TLS 证书失败：${String(error)}`)
      return null
    }
  })
  handle('server:select-tls-file', async () => {
    try {
      return await options.desktop.selectTlsFile()
    } catch (error) {
      diagnostics.record(`选择 TLS 文件失败：${String(error)}`)
      throw error
    }
  })
  handle('pairing:approval', options.pairingApproval.current)
  handle('pairing:create', connection.createPairing)
  handle('pairing:approval:complete', (value) => {
    if (
      typeof value !== 'object' ||
      value === null ||
      !('id' in value) ||
      typeof value.id !== 'string' ||
      !('approved' in value) ||
      typeof value.approved !== 'boolean'
    ) {
      throw new Error('Invalid pairing approval')
    }
    return options.pairingApproval.complete(value.id, value.approved)
  })
  handle('pairing:revoke', (id) => {
    if (typeof id !== 'string') {
      throw new Error('Invalid trust ID')
    }
    connection.revoke(id)
  })
}
