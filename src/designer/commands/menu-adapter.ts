/**
 * 命令 → 菜单条目适配：菜单栏与右键菜单共用。
 * 菜单只认识 ContextMenuItem，命令注册表是唯一的数据源，二者经此桥接。
 */

import type { ContextMenuItem } from '@/designer/ui/menu-types'

import type { CommandDefinition } from './types'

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
): ContextMenuItem {
  return {
    action: () => execute(command.id),
    checked: command.checked?.(),
    danger: command.danger,
    disabled: command.enabled ? !command.enabled() : false,
    help: command.help,
    icon: typeof command.icon === 'function' ? command.icon() : command.icon,
    label: command.label?.() ?? command.title,
    shortcut: primaryShortcut(command),
    type: 'item',
  }
}
