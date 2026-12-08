import type { createDesktopUpdate } from '../../services/desktop-update'
import type { DesktopIpcScope } from '../ipc-manager'

/** 校验工作区提交的本地操作标识，拒绝过期或无关的请求。 */
function updateId(value: unknown): string {
  if (typeof value !== 'string' || !/^[a-f0-9]{32}$/.test(value)) {
    throw new Error('无效的离线升级标识')
  }
  return value
}

/** 只有内置工作区主 frame 可以批准传输或安装。 */
export function registerUpdateIpc(
  { handle }: DesktopIpcScope,
  update: Pick<
    ReturnType<typeof createDesktopUpdate>,
    'decide' | 'dismiss' | 'install' | 'state'
  >,
): void {
  handle('update:decide', (value) => {
    if (
      typeof value !== 'object' ||
      value === null ||
      !('id' in value) ||
      !('approved' in value) ||
      typeof value.approved !== 'boolean'
    ) {
      throw new Error('无效的离线升级确认')
    }
    update.decide(updateId(value.id), value.approved)
  })
  handle('update:dismiss', (id) => update.dismiss(updateId(id)))
  handle('update:install', (id) => update.install(updateId(id)))
  handle('update:state', update.state)
}
