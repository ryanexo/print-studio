import type { MenuAction } from '../../shared/contracts'

import { trans } from '../locales/runtime'

/** 工作区可执行的页面、操作和界面命令。 */
export type WorkspaceCommandId =
  | 'about'
  | 'connection-settings'
  | 'devtools'
  | 'job-issues'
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
  aliases?: string[]
  developer?: boolean
  group: 'actions' | 'appearance' | 'system' | 'workspace'
  icon:
    | 'about'
    | 'connection'
    | 'dashboard'
    | 'logs'
    | 'panel'
    | 'print'
    | 'settings'
    | 'task'
    | 'tools'
  id: WorkspaceCommandId
  label: string
  navigation?: 'jobs' | true
}

/** 可在工作区命令面板中访问的页面和操作。 */
export const workspaceCommands: WorkspaceCommand[] = [
  {
    group: 'workspace',
    icon: 'dashboard',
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
    group: 'system',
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
    group: 'system',
    icon: 'settings',
    id: 'connection-settings',
    label: 'client.configuration.connectionTitle',
  },
  {
    group: 'workspace',
    icon: 'task',
    id: 'queue',
    label: 'client.jobs.queue',
    navigation: 'jobs',
  },
  {
    group: 'workspace',
    icon: 'task',
    id: 'history',
    label: 'client.jobs.history',
    navigation: 'jobs',
  },
  {
    aliases: ['client.workspace.commandAliases.jobIssues'],
    group: 'actions',
    icon: 'task',
    id: 'job-issues',
    label: 'client.overview.viewIssues',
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
  options: { recent?: readonly WorkspaceCommandId[] } = {},
): WorkspaceCommand[] {
  const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean)
  const matches = workspaceCommands.filter((command) => {
    if (command.developer && !developer) {
      return false
    }
    if (!terms.length) {
      return true
    }
    const searchable = [
      trans(command.label),
      trans(`client.workspace.commandGroups.${command.group}`),
      command.id,
      ...(command.aliases ?? []).map((key) => trans(key)),
    ]
      .join(' ')
      .toLocaleLowerCase()
    return terms.every((term) => searchable.includes(term))
  })
  if (terms.length || !options.recent?.length) {
    return matches
  }
  const recent = options.recent.flatMap((id) =>
    matches.filter((item) => item.id === id),
  )
  return [
    ...recent,
    ...matches.filter((item) => !options.recent?.includes(item.id)),
  ]
}
