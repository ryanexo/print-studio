/**
 * 菜单/右键菜单条目类型，菜单栏与右键菜单共用。
 */

/** 普通菜单项：点击执行一个动作。 */
export interface MenuItemAction {
  action: () => void
  checked?: boolean
  /** 关联的命令 id，渲染为 `data-command` 属性（教程引导定位用）。 */
  commandId?: string
  danger?: boolean
  disabled?: boolean
  /** 悬停提示：解释该菜单项的作用（帮助不熟悉的概念，如循环区块） */
  help?: string
  icon?: string
  /** 点击后保持菜单打开（分段选择器选项等需要连续操作的条目）。 */
  keepOpen?: boolean
  label: string
  shortcut?: string
  type: 'item'
}

export interface MenuDivider {
  type: 'divider'
}

/** 子菜单：把相关命令归组到二级菜单。 */
export interface MenuSubmenu {
  icon?: string
  items: ContextMenuItem[]
  label: string
  type: 'submenu'
}

/** 分段选择器：把同组相关命令合并为一行分段控件。 */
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
