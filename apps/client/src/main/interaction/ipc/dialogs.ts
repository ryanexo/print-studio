import type { DesktopDialogRequest } from '@/shared/contracts'
import type { DesktopDialogIpcResult } from '@/shared/ipc'

import type { createDiagnosticLog } from '../../infrastructure/diagnostics/log'
import type { createPairingApproval } from '../../services/pairing-approval'
import type { createPrinterSelection } from '../../services/printer-selection'
import type { createDesktopWindow } from '../desktop-window'
import type { DesktopIpcScope } from '../ipc-manager'

/** 根据当前待处理请求打开或撤回工作区对话框。 */
export function registerDialogIpc(
  { handle }: DesktopIpcScope,
  options: {
    desktop: Pick<ReturnType<typeof createDesktopWindow>, 'dialogs'>
    diagnostics: Pick<ReturnType<typeof createDiagnosticLog>, 'record'>
    pairingApproval: Pick<ReturnType<typeof createPairingApproval>, 'current'>
    printerSelection: Pick<ReturnType<typeof createPrinterSelection>, 'current'>
  },
): void {
  const { diagnostics } = options
  async function openDialog(
    request: DesktopDialogRequest,
  ): Promise<DesktopDialogIpcResult> {
    try {
      return await options.desktop.dialogs.open(request)
    } catch (error) {
      diagnostics.record(`对话框打开失败：${String(error)}`)
      return { error: true }
    }
  }

  handle('dialog:dismiss', (id) => {
    if (typeof id !== 'string') {
      throw new Error('Invalid dialog ID')
    }
    options.desktop.dialogs.dismiss(id)
  })
  handle('dialog:open', (value) => {
    if (typeof value !== 'object' || value === null) {
      throw new Error('Invalid dialog request')
    }
    const request = value as Record<string, unknown>
    if (
      typeof request.id !== 'string' ||
      !request.id ||
      typeof request.title !== 'string'
    ) {
      throw new Error('Invalid dialog request')
    }
    if (request.kind === 'notice' || request.kind === 'prompt') {
      if (
        (request.kind === 'notice' && typeof request.message !== 'string') ||
        (request.message !== undefined &&
          typeof request.message !== 'string') ||
        (request.cancelLabel !== undefined &&
          typeof request.cancelLabel !== 'string') ||
        (request.confirmLabel !== undefined &&
          typeof request.confirmLabel !== 'string') ||
        (request.defaultValue !== undefined &&
          typeof request.defaultValue !== 'string') ||
        (request.placeholder !== undefined &&
          typeof request.placeholder !== 'string') ||
        (request.width !== undefined &&
          (!Number.isInteger(request.width) ||
            Number(request.width) < 360 ||
            Number(request.width) > 3000)) ||
        (request.height !== undefined &&
          (!Number.isInteger(request.height) ||
            Number(request.height) < 200 ||
            Number(request.height) > 3000))
      ) {
        throw new Error('Invalid dialog request')
      }
      const common = {
        cancelLabel: request.cancelLabel,
        confirmLabel: request.confirmLabel,
        height: request.height as number | undefined,
        id: request.id,
        title: request.title,
        width: request.width as number | undefined,
      }
      if (request.kind === 'notice' && typeof request.message === 'string') {
        return openDialog({
          ...common,
          kind: 'notice',
          message: request.message,
        })
      }
      return openDialog({
        ...common,
        defaultValue: request.defaultValue as string | undefined,
        kind: 'prompt',
        message: request.message as string | undefined,
        placeholder: request.placeholder as string | undefined,
      })
    }
    if (typeof request.requestId !== 'string') {
      throw new Error('Invalid dialog request')
    }
    if (request.kind === 'pairing') {
      const approval = options.pairingApproval.current()
      if (!approval || approval.id !== request.requestId) {
        return null
      }
      return openDialog({
        id: request.id,
        kind: 'pairing',
        request: approval,
        title: request.title,
      })
    }
    if (request.kind === 'printer') {
      const selection = options.printerSelection.current()
      if (!selection || selection.id !== request.requestId) {
        return null
      }
      return openDialog({
        id: request.id,
        kind: 'printer',
        request: selection,
        title: request.title,
      })
    }
    throw new Error('Invalid dialog request')
  })
}
