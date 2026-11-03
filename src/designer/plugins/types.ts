/**
 * 插件契约：设计器一切可扩展能力的统一安装单元。
 * 插件拿到 EditorContext 后可自由组合：监听事件、注册命令、注册元素/解析器、
 * 读写全局状态；返回的清理函数在插件卸载时执行，保证可插拔、可热替换。
 */

import type { EditorContext } from '@/designer/context/editor-context'

/** 清理函数：解绑监听、注销命令等；插件 dispose 时按注册逆序调用 */
export type PluginDisposer = () => void

export interface DesignerPlugin {
  /** 全局唯一名称，如 'my-company:autosync'；重复安装同一名称会被跳过 */
  name: string
  /** 可选描述（调试 / 文档展示） */
  description?: string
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
  setup: (ctx: EditorContext) => void | PluginDisposer
}
