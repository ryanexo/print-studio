import type { EditorContext } from '@/designer/context/editor-context'
/**
 * 内置插件：把设计器的基础能力本身实现为插件——既完成默认安装，
 * 也示范了插件的完整用法（监听事件 / 注册命令 / 返回清理函数）。
 *
 * - builtinEventsPlugin：把 store 状态与 action 翻译为全局事件（零侵入 store）
 * - builtinCommandsPlugin：注册全部内置命令（快捷键 / 菜单的唯一数据源）
 */
import type { DesignerPlugin } from '@/designer/plugins/types'

import { installBuiltinCommands } from '@/designer/commands/builtins'
import {
  bindElementRegistryEvents,
  bindStoreEvents,
} from '@/designer/events/store-event-bindings'
import { builtinContextMenuGuardPlugin } from '@/designer/plugins/context-menu-guard'
import { elementPreviewsPlugin } from '@/designer/plugins/element-previews'
import { errorHandlingPlugin } from '@/designer/plugins/error-handling'
import { followLayoutPlugin } from '@/designer/plugins/follow-layout'
import { panelsPlugin } from '@/designer/plugins/panels'
import { tdesignFormsPlugin } from '@/designer/plugins/tdesign-forms'
import { trans } from '@/locales/runtime'

export const builtinEventsPlugin: DesignerPlugin = {
  get description() {
    return trans('designer.builtins.eventsPluginDescription')
  },
  name: 'builtin:events',
  setup(ctx) {
    const disposers = [
      bindStoreEvents(ctx.store(), ctx.events),
      bindElementRegistryEvents(ctx.elements, ctx.events),
    ]
    return () => {
      for (const dispose of disposers.reverse()) {
        dispose()
      }
    }
  },
}

export const builtinCommandsPlugin: DesignerPlugin = {
  get description() {
    return trans('designer.builtins.commandsPluginDescription')
  },
  name: 'builtin:commands',
  setup: (ctx) => {
    return installBuiltinCommands(ctx)
  },
}

/** main.ts 的 installDesigner() 调用：按依赖顺序安装内置插件 */
export function installBuiltinPlugins(ctx: EditorContext): void {
  // 错误兜底最先装：后续插件 setup / 命令注册期的异常即刻有出口
  ctx.plugins.use(errorHandlingPlugin)
  ctx.plugins.use(builtinEventsPlugin)
  ctx.plugins.use(followLayoutPlugin)
  ctx.plugins.use(builtinCommandsPlugin)
  ctx.plugins.use(panelsPlugin)
  ctx.plugins.use(elementPreviewsPlugin)
  ctx.plugins.use(tdesignFormsPlugin)
  ctx.plugins.use(builtinContextMenuGuardPlugin)
}
