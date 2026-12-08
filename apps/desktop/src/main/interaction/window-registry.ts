import type { ManagedPageId, WindowType } from '../../shared/interaction'
import type { DesktopIpcEvents } from '../../shared/ipc'

/** 窗口角色与原生窗口样式、预加载和隔离策略的对应关系。 */
interface WindowRoleDefinition {
  file?: string
  frame?: boolean
  javascript?: boolean
  movable?: boolean
  partition?: string
  plugins?: boolean
  preload?: 'desktop' | 'page' | 'preview'
  type?: WindowType
}

/** 客户端可创建的窗口角色。 */
export type WindowRole =
  | 'developer-tools'
  | 'managed-page'
  | 'print-output'
  | 'print-pdf'
  | 'print-preview'
  | 'print-render'
  | 'printer-enumeration'
  | 'workspace'

/** 仅未打包的客户端可接收启动脚本指定的本机开发服务器地址。 */
export function getDevelopmentOrigin(
  packaged: boolean,
  value: string | undefined,
): string | undefined {
  if (packaged || value === undefined) {
    return undefined
  }
  if (
    !/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/.test(value) ||
    !URL.canParse(value)
  ) {
    throw new Error('Invalid Print Studio development origin')
  }
  return new URL(value).origin
}

const roleEvents: Partial<
  Record<WindowRole, readonly (keyof DesktopIpcEvents)[]>
> = {
  'managed-page': [
    'preference:theme-changed',
    'window:data',
    'window:message',
    'window:page-state',
  ],
  'print-preview': ['preference:theme-changed', 'window:page-state'],
  workspace: [
    'jobs:changed',
    'pairing:approval',
    'preference:theme-changed',
    'printers:selection',
    'server:changed',
    'update:changed',
    'window:close-requested',
    'window:hidden',
    'window:message',
    'window:state',
  ],
}

/** 角色可向渲染进程发布的事件。 */
export function canReceiveWindowEvent(
  role: WindowRole,
  channel: keyof DesktopIpcEvents,
): boolean {
  return roleEvents[role]?.includes(channel) ?? false
}

/** 内置 PDF 查看器专用的内存会话。 */
export const PDF_PRINT_PARTITION = 'print-pdf'

/** 每个角色固定其宿主能力和隔离选项。 */
export const windowRoles: Record<
  'print-preview' | 'workspace',
  { file: string }
> &
  Record<WindowRole, WindowRoleDefinition> = {
  'developer-tools': { type: 'tool' },
  'managed-page': { frame: false, preload: 'page' },
  'print-output': {
    javascript: false,
    partition: 'print-renderer',
    type: 'hidden',
  },
  'print-pdf': {
    partition: PDF_PRINT_PARTITION,
    plugins: true,
    type: 'hidden',
  },
  'print-preview': {
    file: 'windows/print-preview.html',
    frame: false,
    movable: false,
    preload: 'preview',
    type: 'tool',
  },
  'print-render': {
    javascript: true,
    partition: 'print-renderer',
    type: 'hidden',
  },
  'printer-enumeration': {
    javascript: false,
    partition: 'print-renderer',
    type: 'hidden',
  },
  workspace: {
    file: 'windows/index.html',
    frame: false,
    preload: 'desktop',
    type: 'main',
  },
}

/** 受管页面的入口、窗口形式与最小桥接能力。 */
export const managedPages: Record<
  ManagedPageId,
  { file: string; types: readonly WindowType[] }
> = {
  render: {
    file: 'windows/render.html',
    types: ['drawer', 'page', 'popup', 'tool'],
  },
}

/** 窗口角色是否允许读取桌面主题偏好。 */
export function canReadWindowPreferences(role: WindowRole): boolean {
  return roleEvents[role]?.includes('preference:theme-changed') ?? false
}

/** 判断页面标识是否对应已注册的打包入口。 */
export function isManagedPageId(value: unknown): value is ManagedPageId {
  return typeof value === 'string' && Object.hasOwn(managedPages, value)
}
