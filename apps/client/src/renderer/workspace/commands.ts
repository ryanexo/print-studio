import type { MenuAction } from '@/shared/contracts'

import { trans } from '../locales/runtime'

/** 工作区可执行的页面、操作和界面命令。 */
export type WorkspaceCommandId =
  | 'about'
  | 'devtools'
  | 'overview'
  | 'quit'
  | 'refresh-printers'
  | 'theme-dark'
  | 'theme-light'
  | 'theme-system'
  | 'toggle-sidebar'
  | 'update'
  | 'version'
  | MenuAction

/** 工作区命令描述，导航和命令面板共享同一组入口。 */
export interface WorkspaceCommand {
  developer?: boolean
  group: 'actions' | 'appearance' | 'system' | 'workspace'
  icon:
    | 'about'
    | 'connection'
    | 'home'
    | 'logs'
    | 'panel'
    | 'print'
    | 'settings'
    | 'task'
    | 'tools'
  id: WorkspaceCommandId
  label: string
  navigation?: boolean
}

/** 工作区可发现的页面和快捷操作。 */
export const workspaceCommands: WorkspaceCommand[] = [
  {
    group: 'workspace',
    icon: 'home',
    id: 'overview',
    label: 'client.overview.navigation',
    navigation: true,
  },
  {
    group: 'workspace',
    icon: 'task',
    id: 'jobs',
    label: 'client.jobs.jobs',
    navigation: true,
  },
  {
    group: 'workspace',
    icon: 'print',
    id: 'printers',
    label: 'client.menu.printers',
    navigation: true,
  },
  {
    group: 'workspace',
    icon: 'connection',
    id: 'connection',
    label: 'client.connection.title',
    navigation: true,
  },
  {
    group: 'workspace',
    icon: 'logs',
    id: 'logs',
    label: 'client.logs.title',
    navigation: true,
  },
  {
    group: 'system',
    icon: 'settings',
    id: 'configuration',
    label: 'client.configuration.title',
    navigation: true,
  },
  {
    group: 'actions',
    icon: 'task',
    id: 'queue',
    label: 'client.jobs.views.queue',
  },
  {
    group: 'actions',
    icon: 'task',
    id: 'history',
    label: 'client.jobs.views.history',
  },
  {
    group: 'actions',
    icon: 'connection',
    id: 'pairing',
    label: 'client.connection.generatePairing',
  },
  {
    group: 'actions',
    icon: 'connection',
    id: 'reconnect',
    label: 'client.menu.reconnect',
  },
  {
    group: 'actions',
    icon: 'print',
    id: 'refresh-printers',
    label: 'client.printers.refresh',
  },
  {
    group: 'appearance',
    icon: 'panel',
    id: 'toggle-sidebar',
    label: 'client.workspace.toggleSidebar',
  },
  {
    group: 'appearance',
    icon: 'settings',
    id: 'theme-light',
    label: 'client.workspace.themeLight',
  },
  {
    group: 'appearance',
    icon: 'settings',
    id: 'theme-dark',
    label: 'client.workspace.themeDark',
  },
  {
    group: 'appearance',
    icon: 'settings',
    id: 'theme-system',
    label: 'client.workspace.themeSystem',
  },
  {
    group: 'system',
    icon: 'about',
    id: 'version',
    label: 'client.menu.version',
  },
  { group: 'system', icon: 'about', id: 'update', label: 'client.menu.update' },
  { group: 'system', icon: 'about', id: 'about', label: 'client.menu.about' },
  {
    developer: true,
    group: 'system',
    icon: 'tools',
    id: 'devtools',
    label: 'client.menu.devtools',
  },
  { group: 'system', icon: 'tools', id: 'quit', label: 'client.menu.quit' },
]

/** 按命令名称和分组筛选工作区入口。 */
export function searchWorkspaceCommands(
  query: string,
  developer: boolean,
): WorkspaceCommand[] {
  const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean)
  return workspaceCommands.filter((command) => {
    if (command.developer && !developer) {
      return false
    }
    const searchable =
      `${trans(command.label)} ${trans(`client.workspace.commandGroups.${command.group}`)} ${command.id}`.toLocaleLowerCase()
    return terms.every((term) => searchable.includes(term))
  })
}
