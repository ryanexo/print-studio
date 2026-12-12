import type { DesignerPlugin } from './internal-plugin'

import { trans } from '../../locales/runtime'
import ControlPanel from '../components/panels/control-panel.vue'
import DocumentPanel from '../components/panels/document-panel.vue'
import LayersPanel from '../components/panels/layers-panel.vue'
import PagesPanel from '../components/panels/pages-panel.vue'

/** 内置面板插件：注册属性、文档、页面及图层停靠面板与「重置面板布局」命令。 */
export const panelsPlugin: DesignerPlugin = {
  name: 'builtin:panels',
  setup(ctx) {
    const panel = ctx.store().panel
    const disposers = [
      panel.register({
        component: ControlPanel,
        icon: 'file',
        id: 'control',
        title: function () {
          return trans('designer.controlPanel.panelTitle')
        },
      }),
      panel.register({
        component: DocumentPanel,
        defaultTabWith: 'control',
        icon: 'file',
        id: 'document',
        title: function () {
          return trans('designer.controlPanel.documentSection')
        },
      }),
      panel.register({
        component: PagesPanel,
        defaultCollapsedColumn: true,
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
