import type { EditorContext } from '../context/editor-context'
import type { DesignerPlugin } from './types'

import { installDomainCommands } from '../commands/domain-commands'
import {
  bindElementRegistryEvents,
  bindStoreEvents,
} from '../events/store-event-bindings'
import { followLayoutPlugin } from './follow-layout'

/** 领域事件桥接插件：把 store 状态与 action 翻译为全局设计器事件。 */
export const builtinEventsPlugin: DesignerPlugin = {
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

/** 安装领域内置插件：事件桥接、领域命令与跟随块布局。 */
export function installDomainPlugins(ctx: EditorContext): void {
  for (const plugin of [
    builtinEventsPlugin,
    domainCommandsPlugin,
    followLayoutPlugin,
  ]) {
    if (!ctx.plugins.has(plugin.name)) {
      ctx.plugins.trustHostPlugin(plugin)
      ctx.plugins.use(plugin)
    }
  }
}

/** 领域命令插件：注册文档、编辑、元素、成组、数据源等领域命令。 */
export const domainCommandsPlugin: DesignerPlugin = {
  name: 'builtin:domain-commands',
  setup: installDomainCommands,
}
