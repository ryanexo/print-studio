import type { EditorContext } from '../context/editor-context'
import type { ToolItem } from '../tools'
/**
 * 命令层类型：命令是"可被命名的动作"——快捷键、菜单项、右键菜单、插件调用
 * 都指向同一条命令。扩展新增功能 = 注册一条命令，自动获得快捷键与菜单能力。
 */

import { trans } from '../../locales/runtime'

/** 菜单栏分组（顶部菜单顺序即此顺序） */
export type CommandGroup =
  'data' | 'edit' | 'export' | 'file' | 'help' | 'layout' | 'page' | 'view'

/** 各菜单分组的展示标题（每次读取时求值翻译，跟随当前语言）。 */
export const COMMAND_GROUP_LABELS: Record<CommandGroup, string> = {
  get data() {
    return trans('designer.types.data')
  },
  get edit() {
    return trans('designer.types.edit')
  },
  get export() {
    return trans('designer.types.export')
  },
  get file() {
    return trans('designer.types.file')
  },
  get help() {
    return trans('designer.types.help')
  },
  get layout() {
    return trans('designer.types.layout')
  },
  get page() {
    return trans('designer.types.page')
  },
  get view() {
    return trans('designer.types.view')
  },
}

/** 菜单条目对命令默认展示的覆盖项（定制单个菜单条目时传入）。 */
export interface CommandMenuEntry {
  /** 传给命令执行体的实参。 */
  args?: unknown[]
  /** 覆盖悬停帮助文案。 */
  help?: string
  /** 覆盖菜单图标名。 */
  icon?: string
  /** 覆盖菜单展示标题。 */
  label?: string
}

/** 子菜单 / 分段选择器的归组与展示信息。 */
export interface CommandSubmenu {
  /** 子菜单 / 分段选择器的图标名。 */
  icon?: string
  /** 归组键：相同 id 的命令合并进同一子菜单 / 分段选择器。 */
  id: string
  /** 子菜单 / 分段选择器的展示标题。 */
  label: string
}

/**
 * 命令定义：一条可执行动作及其菜单、快捷键展示配置。
 *
 * 经 `ctx.commands.register(...)` 注册到命令注册表；同 id 重复注册整条替换，
 * 可覆盖内置命令。`group` / `order` / `submenu` / `segment` 控制菜单呈现，
 * `shortcut` 声明键盘触发。
 *
 * @example
 * ```ts
 * ctx.commands.register({
 *   id: 'order:export',
 *   title: '导出订单',
 *   run: (ctx) => ctx.store().ui.toast('导出完成'),
 * })
 * ```
 */
export interface CommandDefinition {
  /** 菜单勾选态（视图开关类命令） */
  checked?: (...args: unknown[]) => boolean
  /** 菜单条目以危险样式呈现（如删除类操作） */
  danger?: boolean
  /** 菜单中此条目前插入分隔线 */
  dividerBefore?: boolean
  /** 菜单禁用态（返回 false 时菜单置灰；快捷键不受影响，与既有行为一致） */
  enabled?: (...args: unknown[]) => boolean
  /** 菜单分组；缺省 = 不进菜单（仅快捷键 / 编程调用，如工具切换、微移） */
  group?: CommandGroup
  /** 悬停帮助文案 */
  help?: string
  /** 菜单图标名；可用函数随状态变化（如 lock/unlock） */
  icon?: ((...args: unknown[]) => string) | string
  /** 命令 id，点分命名空间，如 'edit.undo'；同 id 重复注册 = 整条替换（可替换性） */
  id: string
  /** 菜单展示标题；缺省用 title。用于随状态变化的条目（如 锁定/解锁） */
  label?: (...args: unknown[]) => string
  /**
   * 多条目命令的菜单条目清单：声明后命令按条目逐条展开为多个菜单项
   * （每条目可覆盖 label / icon / args 等）；缺省生成单条。
   */
  menuItems?: () => CommandMenuEntry[]
  /** 同组内菜单排序（小的在前） */
  order?: number
  /**
   * 快捷键触发时是否阻止浏览器默认行为（缺省 true）。
   * 复制/剪切/粘贴、工具字母键、Esc 等需要放行默认行为的命令设为 false。
   */
  preventDefault?: boolean
  /**
   * 执行体。ctx 提供事件总线 / 注册表 / 惰性 store 等全部能力；
   * args 为 execute() 透传的参数（如带参命令的 groupId、触发时的键盘事件）。
   */
  run: (ctx: EditorContext, ...args: unknown[]) => unknown
  /** 将相关命令合并为一行分段选择器。 */
  segment?: CommandSubmenu
  /**
   * 规范化快捷键字符串（Ctrl/Shift/Alt + key），可多个。
   * 声明后自动获得键盘触发能力，与菜单解耦。
   */
  shortcut?: string | string[]
  /** 将命令归入子菜单：相同归组 id 的命令合并为同一二级菜单。 */
  submenu?: CommandSubmenu
  /** 默认标题（菜单 / 日志展示） */
  title: string
  /** 命令关联的工具项；声明后工具栏据此渲染按钮并响应工具激活。 */
  tool?: ToolItem
}
