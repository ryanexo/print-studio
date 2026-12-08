/** 仅向受信工作区暴露的离线升级状态，不含签名或文件路径。 */
export type DesktopUpdateState =
  | { canInstall: boolean; id: string; phase: 'ready'; version: string }
  | { id: string; phase: 'installing'; version: string }
  | {
      id: string
      origin: string
      phase: 'offered'
      size: number
      version: string
    }
  | { phase: 'disabled' | 'idle' }
  | { phase: 'receiving'; received: number; size: number; version: string }

/** 本地安装请求的结果；打印忙时保留已验证的包。 */
export type DesktopUpdateInstallResult = 'busy' | 'started' | 'unavailable'
