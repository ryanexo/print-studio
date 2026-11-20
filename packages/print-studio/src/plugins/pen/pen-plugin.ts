import { markRaw } from 'vue'

import type { DesignerPlugin, PluginDefinition } from '@/designer/plugins/types'

import { PEN_ELEMENT_TYPE } from './element'
import PenOverlay from './pen-overlay.vue'

export const penToolPlugin: PluginDefinition = {
  manifest: {
    apiVersion: '1.0',
    id: 'print-studio:pen-tool',
    permissions: ['canvas', 'commands', 'document:write', 'panels'],
    version: '1.0.0',
  },
  setup(context) {
    context.canvas.registerElementTool(PEN_ELEMENT_TYPE)
    context.slots.add('designer.shell.after', 'pen.overlay', {
      component: markRaw(PenOverlay),
      props: { context },
    })
  },
}

/** 默认装配遵循宿主已有的 UI 插件作用域，单独安装的实例保留所有权。 */
export const penToolPreset: DesignerPlugin = {
  name: 'builtin:pen-tool',
  setup(context) {
    if (context.plugins.has(penToolPlugin.manifest.id)) {
      return
    }
    context.plugins.use(penToolPlugin)
    return () => {
      context.plugins.dispose(penToolPlugin.manifest.id)
    }
  },
}
