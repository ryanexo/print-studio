import type { DesignerPlugin } from '@/designer/plugins/types'
/**
 * 右键守卫插件：设计器整体屏蔽浏览器原生右键菜单。
 *
 * 在 document capture 阶段无条件 preventDefault：capture 只提前拦截、不中断传播，
 * 因此自带自定义菜单的入口（页面表面 / 元素 / 参考线 / 图层行 / 画布虚无区域）
 * 照常触发各自的 contextmenu handler 并打开自定义菜单；其余一切区域
 * （工具栏 / 面板 / 标尺 / 对话框 / 锁定参考线等）原生菜单被压制，右键无响应。
 *
 * 覆盖 document 而非仅根节点：capture 只在 document 级监听才能同时拦截设计器
 * 内部与 teleport 到 body 的弹层。未配置 ctx.root 时全 document 生效；配置
 * ctx.root 时仅拦截根节点内部区域，根节点之外（宿主页面等）保留原生右键菜单。
 * 卸载时移除监听，保证可 dispose / 热替换。
 */

import { trans } from '@/locales/runtime'

/** 右键守卫插件：设计器整体屏蔽浏览器原生右键菜单，行为详见模块头注释。 */
export const builtinContextMenuGuardPlugin: DesignerPlugin = {
  get description() {
    return trans('designer.contextMenuGuard.pluginDescription')
  },
  name: 'builtin:context-menu-guard',
  setup: (ctx) => {
    const onContextMenu = (event: MouseEvent): void => {
      const root = ctx.root?.()
      if (
        ctx.root &&
        (!root ||
          !(event.target instanceof Node) ||
          !root.contains(event.target))
      ) {
        return
      }
      event.preventDefault()
    }
    document.addEventListener('contextmenu', onContextMenu, true)
    return () => {
      document.removeEventListener('contextmenu', onContextMenu, true)
    }
  },
}
