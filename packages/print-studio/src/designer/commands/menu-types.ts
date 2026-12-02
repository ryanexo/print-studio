/**
 * 菜单/右键菜单条目类型，菜单栏与右键菜单共用。
 */

/** 普通菜单项：点击执行一个动作。 */
export interface MenuItemAction {
  /** 点击时执行的动作。 */
  action: () => void
  /** 是否显示勾选态（视图开关类条目）。 */
  checked?: boolean
  /** 关联的命令 id，渲染为 `data-command` 属性（教程引导定位用）。 */
  commandId?: string
  /** 是否以危险样式呈现。 */
  danger?: boolean
  /** 是否禁用（置灰，不可点击）。 */
  disabled?: boolean
  /** 悬停提示：解释该菜单项的作用（帮助不熟悉的概念，如循环区块） */
  help?: string
  /** 图标名。 */
  icon?: string
  /** 点击后保持菜单打开（分段选择器选项等需要连续操作的条目）。 */
  keepOpen?: boolean
  /** 展示标题。 */
  label: string
  /** 菜单右侧展示的快捷键文案。 */
  shortcut?: string
  /** 判别字段：普通菜单项。 */
  type: 'item'
}

/** 分隔线：在菜单条目之间插入水平分隔。 */
export interface MenuDivider {
  /** 判别字段：分隔线。 */
  type: 'divider'
}

/** 子菜单：把相关命令归组到二级菜单。 */
export interface MenuSubmenu {
  /** 子菜单图标名。 */
  icon?: string
  /** 子菜单包含的条目列表。 */
  items: ContextMenuItem[]
  /** 子菜单展示标题。 */
  label: string
  /** 判别字段：子菜单。 */
  type: 'submenu'
}

/** 分段选择器：把同组相关命令合并为一行分段控件。 */
export interface MenuSegment {
  /** 分段选择器图标名。 */
  icon?: string
  /** 分段选择器包含的选项列表。 */
  items: MenuItemAction[]
  /** 分段选择器展示标题。 */
  label: string
  /** 判别字段：分段选择器。 */
  type: 'segment'
}

/** 菜单条目联合类型：菜单栏与右键菜单共用的四种条目形态。 */
export type ContextMenuItem =
  MenuDivider | MenuItemAction | MenuSegment | MenuSubmenu

/** 创建分隔线条目。 */
export function divider(): MenuDivider {
  return { type: 'divider' }
}

/**
 * 创建普通菜单项。
 *
 * @param label - 展示标题。
 * @param action - 点击时执行的动作。
 * @param extra - 可选的其余字段（图标、快捷键、危险样式等）。
 * @returns 菜单项条目。
 */
export function menuItem(
  label: string,
  action: () => void,
  extra: Partial<Omit<MenuItemAction, 'action' | 'label' | 'type'>> = {},
): MenuItemAction {
  return { action, label, type: 'item', ...extra }
}
