/**
 * 命令 → 菜单条目适配：菜单栏与右键菜单共用。
 * 菜单只认识 ContextMenuItem，命令注册表是唯一的数据源，二者经此桥接。
 */

import type {
  ContextMenuItem,
  MenuItemAction,
  MenuSegment,
  MenuSubmenu,
} from '@/designer/commands/menu-types'

import type { CommandRegistry } from './command-registry'
import type { CommandDefinition, CommandMenuEntry } from './types'

import { divider } from './menu-types'

/** 取主快捷键（用于菜单右侧提示文案） */
export function primaryShortcut(
  command: CommandDefinition,
): string | undefined {
  if (command.shortcut === undefined) {
    return undefined
  }
  return Array.isArray(command.shortcut)
    ? command.shortcut[0]
    : command.shortcut
}

/** 把命令渲染为菜单条目；勾选/禁用/动态文案在求值时读取（响应式菜单 computed 内调用即自动追踪） */
export function toMenuItem(
  command: CommandDefinition,
  execute: (id: string, ...args: unknown[]) => void,
  entry: CommandMenuEntry = {},
): MenuItemAction {
  return {
    action: () => execute(command.id, ...(entry.args ?? [])),
    checked: command.checked?.(...(entry.args ?? [])),
    commandId: command.id,
    danger: command.danger,
    disabled: command.enabled ? !command.enabled(...(entry.args ?? [])) : false,
    help: entry.help ?? command.help,
    icon:
      entry.icon ??
      (typeof command.icon === 'function'
        ? command.icon(...(entry.args ?? []))
        : command.icon),
    label:
      entry.label ?? command.label?.(...(entry.args ?? [])) ?? command.title,
    shortcut: primaryShortcut(command),
    type: 'item',
  }
}

/** 把命令展开为菜单条目：声明 `menuItems` 的多条目命令逐条展开，缺省生成单条。 */
export function toMenuItems(
  command: CommandDefinition,
  execute: (id: string, ...args: unknown[]) => void,
): MenuItemAction[] {
  return (command.menuItems?.() ?? [{}]).map((entry) => {
    return toMenuItem(command, execute, entry)
  })
}

/**
 * 按条目清单从注册表取命令并渲染为菜单条目；清单项可为命令 id 字符串，
 * 或带 `id` 与展示覆盖项的对象。未注册的命令跳过。
 */
export function commandMenuItems(
  registry: CommandRegistry,
  entries: ((CommandMenuEntry & { id: string }) | string)[],
  execute: (id: string, ...args: unknown[]) => void,
): ContextMenuItem[] {
  return entries.flatMap((entry) => {
    const id = typeof entry === 'string' ? entry : entry.id
    const command = registry.get(id)
    if (!command) {
      return []
    }
    return [
      toMenuItem(command, execute, typeof entry === 'string' ? {} : entry),
    ]
  })
}

/**
 * 将命令列表构建为完整菜单结构：`segment` 相同的命令合并为分段选择器，
 * `submenu` 相同的命令归入同一子菜单，`dividerBefore` 在条目前插入分隔线。
 */
export function buildCommandMenuItems(
  commands: CommandDefinition[],
  execute: (id: string, ...args: unknown[]) => void,
): ContextMenuItem[] {
  const items: ContextMenuItem[] = []
  const segments = new Map<string, MenuSegment>()
  const submenus = new Map<string, MenuSubmenu>()

  for (const command of commands) {
    const entries = toMenuItems(command, execute)
    if (entries.length === 0) {
      continue
    }

    if (command.segment) {
      const { icon, id, label } = command.segment
      let segment = segments.get(id)
      if (!segment) {
        if (command.dividerBefore && items.length > 0) {
          items.push(divider())
        }
        segment = { icon, items: [], label, type: 'segment' }
        segments.set(id, segment)
        items.push(segment)
      }
      segment.items.push(
        ...entries.map((entry) => {
          return { ...entry, keepOpen: true }
        }),
      )
      continue
    }

    let target = items
    if (command.submenu) {
      const { icon, id, label } = command.submenu
      let submenu = submenus.get(id)
      if (!submenu) {
        submenu = { icon, items: [], label, type: 'submenu' }
        submenus.set(id, submenu)
        items.push(submenu)
      }
      target = submenu.items
    }

    if (
      command.dividerBefore &&
      target.length > 0 &&
      target[target.length - 1].type !== 'divider'
    ) {
      target.push(divider())
    }
    target.push(...entries)
  }
  return items
}
