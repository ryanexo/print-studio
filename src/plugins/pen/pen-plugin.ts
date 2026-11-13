import { markRaw } from 'vue'

import type { DesignerPlugin, PluginDefinition } from '@/designer/plugins/types'

import { createPenElement } from './element'
import { penLocale } from './locale'
import PenOverlay from './pen-overlay.vue'
import PenPreview from './pen-preview.vue'

export const penToolPlugin: PluginDefinition = {
  manifest: {
    apiVersion: '1.0',
    id: 'print-studio:pen-tool',
    permissions: ['canvas', 'commands', 'document:write', 'locales', 'panels'],
    version: '1.0.0',
  },
  setup(context) {
    context.locales.register(penLocale)
    const releaseElement = context.canvas.registerElement(
      {
        ...createPenElement(),
        previewComponent: markRaw(PenPreview),
      },
      { replace: true },
    )
    context.slots.add('designer.shell.after', 'pen.overlay', {
      component: markRaw(PenOverlay),
      props: { context },
    })
    return releaseElement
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
