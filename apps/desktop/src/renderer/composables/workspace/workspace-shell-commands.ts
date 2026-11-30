import type {
  InteractionDialogApi,
  InteractionWindowApi,
} from '../../../shared/interaction'
import type { DesktopThemeMode } from '../../../shared/preferences'
import type { WorkspaceCommandId } from '../../services/commands'
import type { useDesktopWorkspace } from '../use-desktop-workspace'

import { trans } from '../../locales/runtime'

/** 分发外壳专属命令，其余命令由工作区导航执行。 */
export function createWorkspaceShellCommands(options: {
  dialog: Pick<InteractionDialogApi, 'alert'>
  toggleSidebar: () => void
  version: () => string
  window: Pick<InteractionWindowApi, 'action'>
  workspace: Pick<
    ReturnType<typeof useDesktopWorkspace>,
    'dispatchMenuAction' | 'refreshPrinters' | 'setTheme'
  >
}): (id: WorkspaceCommandId) => Promise<void> {
  const { dialog, window, workspace } = options
  const versionMessage = () => `Print Studio ${options.version()}`
  const setTheme = (mode: DesktopThemeMode) => () => workspace.setTheme(mode)
  const handlers = {
    about: () =>
      dialog.alert({
        message: `${versionMessage()}\n${trans('client.menu.aboutDescription')}`,
        title: trans('client.menu.about'),
      }),
    devtools: () => window.action('devtools'),
    quit: () => window.action('quit'),
    'refresh-printers': () => workspace.refreshPrinters(true),
    'theme-dark': setTheme('dark'),
    'theme-light': setTheme('light'),
    'theme-system': setTheme('system'),
    'toggle-sidebar': options.toggleSidebar,
    update: () =>
      dialog.alert({
        message: trans('client.menu.updateMessage'),
        title: trans('client.menu.update'),
      }),
    version: () =>
      dialog.alert({
        message: versionMessage(),
        title: trans('client.menu.version'),
      }),
  } satisfies Partial<Record<WorkspaceCommandId, () => unknown>>

  /** 区分外壳与导航命令，新增命令必须归属其中之一。 */
  function isShellCommand(id: WorkspaceCommandId): id is keyof typeof handlers {
    return Object.hasOwn(handlers, id)
  }

  return async (id) => {
    if (isShellCommand(id)) {
      await handlers[id]()
    } else {
      await workspace.dispatchMenuAction(id)
    }
  }
}
