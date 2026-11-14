/**
 * 菜单/右键菜单条目类型，菜单栏与右键菜单共用。
 */

export interface MenuItemAction {
  action: () => void
  checked?: boolean
  commandId?: string
  danger?: boolean
  disabled?: boolean
  /** 悬停提示：解释该菜单项的作用（帮助不熟悉的概念，如循环区块） */
  help?: string
  icon?: string
  keepOpen?: boolean
  label: string
  shortcut?: string
  type: 'item'
}

export interface MenuDivider {
  type: 'divider'
}

export interface MenuSubmenu {
  icon?: string
  items: ContextMenuItem[]
  label: string
  type: 'submenu'
}

export interface MenuSegment {
  icon?: string
  items: MenuItemAction[]
  label: string
  type: 'segment'
}

export type ContextMenuItem =
  MenuDivider | MenuItemAction | MenuSegment | MenuSubmenu

export function divider(): MenuDivider {
  return { type: 'divider' }
}

export function menuItem(
  label: string,
  action: () => void,
  extra: Partial<Omit<MenuItemAction, 'action' | 'label' | 'type'>> = {},
): MenuItemAction {
  return { action, label, type: 'item', ...extra }
}
