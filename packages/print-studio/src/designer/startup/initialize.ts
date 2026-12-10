import type { EditorContext } from '../context/editor-context'
import type { DesignerPluginFactory, PluginInput } from '../plugins/types'
import type { DesignerBootstrapOptions } from './bootstrap'
import type { StartupLifecycle } from './lifecycle'

import { installBuiltinPlugins } from '../plugins/builtins'
import { createPresetsPlugin } from '../presets'

export async function initializeDesigner(
  ctx: EditorContext,
  options: DesignerBootstrapOptions,
  signal: AbortSignal,
  lifecycle: StartupLifecycle,
): Promise<void> {
  async function usePlugin<Options>(
    extension: DesignerPluginFactory<Options> | PluginInput,
    options?: Options,
  ): Promise<void> {
    signal.throwIfAborted()
    const plugin =
      'createPlugin' in extension ? extension.createPlugin(options) : extension
    await ctx.plugins.useScoped(plugin, (dispose) => lifecycle.defer(dispose))
  }

  async function setupHost(): Promise<void> {
    if (!options.setup) {
      return
    }
    let pending = Promise.resolve()
    let isRegistering = true
    function use<Options>(
      extension: DesignerPluginFactory<Options> | PluginInput,
      options?: Options,
    ): Promise<void> {
      if (!isRegistering) {
        throw new Error('The designer startup setup has finished')
      }
      pending = pending.then(() => usePlugin(extension, options))
      void pending.catch(() => {})
      return pending
    }
    try {
      await options.setup({ use })
      await pending
    } finally {
      isRegistering = false
    }
  }

  installBuiltinPlugins(ctx, (plugin) => {
    lifecycle.defer(ctx.plugins.useScoped(plugin))
  })
  const store = ctx.store()
  if (options.settings) {
    store.view.updateSettings(options.settings)
  }
  if (options.zIndex !== undefined) {
    store.zIndex.configure(options.zIndex)
  }
  const presets = createPresetsPlugin(options.presets ?? {})
  ctx.plugins.trustHostPlugin(presets)
  lifecycle.defer(ctx.plugins.useScoped(presets))
  for (const plugin of options.plugins ?? []) {
    await usePlugin(plugin)
  }
  signal.throwIfAborted()
  await setupHost()
}
