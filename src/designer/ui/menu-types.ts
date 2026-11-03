/**
 * 菜单/右键菜单条目类型，菜单栏与右键菜单共用。
 */

export interface MenuItemAction {
  type: 'item'
  label: string
  icon?: string
  shortcut?: string
  danger?: boolean
  disabled?: boolean
  checked?: boolean
  /** 悬停提示：解释该菜单项的作用（帮助不熟悉的概念，如循环区块） */
  help?: string
  action: () => void
}

export interface MenuDivider {
  type: 'divider'
}

export type ContextMenuItem = MenuItemAction | MenuDivider

export function divider(): MenuDivider {
  return { type: 'divider' }
}

export function menuItem(label: string, action: () => void, extra: Partial<Omit<MenuItemAction, 'type' | 'label' | 'action'>> = {}): MenuItemAction {
  return { type: 'item', label, action, ...extra }
}
