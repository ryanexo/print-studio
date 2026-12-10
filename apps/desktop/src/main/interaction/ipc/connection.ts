import { shell } from 'electron'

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
  const recordFailure = (message: string, error: unknown) => {
    diagnostics.record({
      details: { reason: String(error) },
      domain: 'service',
      level: 'error',
      message,
    })
  }
  handle('server:info', async () => {
    const generatedTls = await connection
      .generatedTlsStatus()
      .catch((error) => {
        recordFailure('检查生成的 TLS 文件失败', error)
        return undefined
      })
    return { ...connection.info(), generatedTls }
  })
  handle('server:test-listener', connection.testListener)
  handle('server:configure', async (value) => {
    try {
      return await connection.configure(value)
    } catch (error) {
      recordFailure('保存连接配置失败', error)
      return null
    }
  })
  handle('server:reconnect', connection.reconnect)
  handle('server:generate-tls-certificate', async () => {
    try {
      return await connection.generateTlsCertificate()
    } catch (error) {
      recordFailure('生成或应用 TLS 证书失败', error)
      return null
    }
  })
  handle('server:delete-generated-tls-certificates', async () => {
    try {
      return await connection.deleteGeneratedTlsCertificates()
    } catch (error) {
      recordFailure('删除生成的 TLS 证书失败', error)
      return null
    }
  })
  handle('server:open-generated-tls-location', async (location) => {
    if (location !== 'certificate' && location !== 'directory') {
      throw new Error('无效的 TLS 文件打开目标')
    }
    try {
      await connection.openGeneratedTlsLocation(location, (path) =>
        shell.openPath(path),
      )
      return true
    } catch (error) {
      recordFailure('打开生成的 TLS 文件失败', error)
      return false
    }
  })
  handle('server:select-tls-file', async () => {
    try {
      return await options.desktop.selectTlsFile()
    } catch (error) {
      recordFailure('选择 TLS 文件失败', error)
      throw error
    }
  })
  handle('pairing:approval', options.pairingApproval.current)
  handle('pairing:create', () => {
    const pairing = connection.createPairing()
    diagnostics.record({
      details: { expiresAt: pairing.expiresAt },
      domain: 'pairing',
      level: 'info',
      message: '配对码已生成',
    })
    return pairing
  })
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
