import type { EditorContext } from '../context/editor-context'
import type { DesignerPlugin } from './types'

import { installDomainCommands } from '../commands/domain-commands'
import {
  bindElementRegistryEvents,
  bindStoreEvents,
} from '../events/store-event-bindings'
import { followLayoutPlugin } from './follow-layout'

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

export const domainCommandsPlugin: DesignerPlugin = {
  name: 'builtin:domain-commands',
  setup: installDomainCommands,
}
