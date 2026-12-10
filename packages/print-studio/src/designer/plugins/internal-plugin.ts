import type { EditorContext } from '../context/editor-context'
import type { PluginDisposer, PluginInput } from './types'

/** 内部插件管理器同时接收设计器内置插件。 */
export type RuntimePluginInput = DesignerPlugin | PluginInput

/** 内置插件：setup 直接接收编辑器上下文，由宿主装配层通过 `trustHostPlugin` 登记后安装。 */
export interface DesignerPlugin {
  /** 可选描述（调试 / 文档展示） */
  description?: string
  /** 全局唯一名称，如 'my-company:autosync'；重复安装同一名称会被跳过 */
  name: string
  /**
   * 安装钩子。可返回清理函数：
   * ```ts
   * setup(ctx) {
   *   const off = ctx.events.on('selection:changed', payload => { ... })
   *   ctx.commands.register({ id: 'my.cmd', title: '我的命令', run: () => {} })
   *   return off
   * }
   * ```
   */
  setup: (ctx: EditorContext) => PluginDisposer | void
}
