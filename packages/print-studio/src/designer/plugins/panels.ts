import type { DesignerPlugin } from '@/designer/plugins/types'

import ControlPanel from '@/designer/components/panels/control-panel.vue'
import LayersPanel from '@/designer/components/panels/layers-panel.vue'
import PagesPanel from '@/designer/components/panels/pages-panel.vue'
import { trans } from '@/locales/runtime'

/** 内置面板插件：注册属性、页面、图层三个停靠面板与「重置面板布局」命令。 */
export const panelsPlugin: DesignerPlugin = {
  name: 'builtin:panels',
  setup(ctx) {
    const panel = ctx.store().panel
    const disposers = [
      panel.register({
        component: ControlPanel,
        icon: 'file',
        id: 'control',
        sectionTitle: function () {
          const key = ctx.getSelection().primary
            ? 'panelTitle'
            : 'documentSection'
          return trans(`designer.controlPanel.${key}`)
        },
        sizing: 'content',
        title: function () {
          return trans('designer.controlPanel.panelTitle')
        },
      }),
      panel.register({
        component: PagesPanel,
        icon: 'file',
        id: 'pages',
        sizing: 'content',
        title: function () {
          return trans('designer.pagesPanel.panelTitle')
        },
      }),
      panel.register({
        component: LayersPanel,
        icon: 'layers',
        id: 'layers',
        title: function () {
          return trans('designer.layersPanel.panelTitle')
        },
      }),
    ]
    const previous = ctx.commands.get('view.resetPanels')
    const command = {
      dividerBefore: true,
      group: 'view' as const,
      icon: 'panel-dock',
      id: 'view.resetPanels',
      order: 100,
      run: function () {
        panel.resetLayout()
      },
      get title() {
        return trans('designer.panelDock.resetTitle')
      },
    }
    ctx.commands.register(command)
    return function () {
      for (const dispose of disposers.reverse()) {
        dispose()
      }
      if (ctx.commands.get(command.id) === command) {
        ctx.commands.unregister(command.id)
        if (previous) {
          ctx.commands.register(previous)
        }
      }
    }
  },
}
