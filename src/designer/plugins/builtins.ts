/**
 * 内置插件：把设计器的基础能力本身实现为插件——既完成默认安装，
 * 也示范了插件的完整用法（监听事件 / 注册命令 / 返回清理函数）。
 *
 * - builtinEventsPlugin：把 store 状态与 action 翻译为全局事件（零侵入 store）
 * - builtinCommandsPlugin：注册全部内置命令（快捷键 / 菜单的唯一数据源）
 */

import type { DesignerPlugin } from '@/designer/plugins/types'
import { bindStoreEvents } from '@/designer/events/store-event-bindings'
import { installBuiltinCommands } from '@/designer/commands/builtins'
import type { EditorContext } from '@/designer/context/editor-context'

export const builtinEventsPlugin: DesignerPlugin = {
  name: 'builtin:events',
  description: '把编辑器状态与动作翻译为全局事件（selection:changed / element:* / history:* …）',
  setup: ctx => bindStoreEvents(ctx.store(), ctx.events),
}

export const builtinCommandsPlugin: DesignerPlugin = {
  name: 'builtin:commands',
  description: '注册全部内置命令（file.* / edit.* / view.* / page.* / data.* / export.* / element.* / tool.use.*）',
  setup: (ctx) => {
    installBuiltinCommands(ctx)
    // 命令注册无清理必要：注册表随 context 生命周期存在
  },
}

/** main.ts 的 installDesigner() 调用：按依赖顺序安装内置插件 */
export function installBuiltinPlugins(ctx: EditorContext): void {
  ctx.plugins.use(builtinEventsPlugin)
  ctx.plugins.use(builtinCommandsPlugin)
}
