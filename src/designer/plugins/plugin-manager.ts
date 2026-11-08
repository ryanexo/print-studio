import type { EditorContext } from '@/designer/context/editor-context'
/**
 * 插件管理器：插件的安装 / 查询 / 卸载，生命周期事件广播。
 * 内置能力（事件绑定、内置命令）本身也以插件形式安装，架构自洽示范。
 */

import { trans } from '@/locales/runtime'

import type { DesignerPlugin, PluginDisposer } from './types'

interface InstalledPlugin {
  dispose?: PluginDisposer
  plugin: DesignerPlugin
}

export class PluginManager {
  private getContext: () => EditorContext
  private installed = new Map<string, InstalledPlugin>()

  constructor(getContext: () => EditorContext) {
    this.getContext = getContext
  }

  /** 卸载插件：调用其清理函数并广播事件，返回是否确实存在 */
  dispose(name: string): boolean {
    const found = this.installed.get(name)
    if (!found) {
      return false
    }
    this.installed.delete(name)
    try {
      found.dispose?.()
    } catch (error) {
      // 清理失败交全局兜底记录，不阻断其余插件卸载
      void this.getContext().errors.capture(error, {
        metadata: { pluginName: name },
        source: 'plugin',
      })
    }
    this.getContext().store().plugin.remove(name)
    return true
  }

  /** 卸载全部插件（按安装逆序） */
  disposeAll(): void {
    for (const name of [...this.installed.keys()].reverse()) {
      this.dispose(name)
    }
  }

  has(name: string): boolean {
    return this.installed.has(name)
  }

  /** 已安装插件名称（按安装顺序） */
  list(): string[] {
    return [...this.installed.keys()]
  }

  /** 安装插件；同名插件已存在时跳过（幂等） */
  use(plugin: DesignerPlugin): void {
    if (this.installed.has(plugin.name)) {
      console.warn(
        trans('designer.pluginManager.alreadyInstalledMessage', {
          pluginName: plugin.name,
        }),
      )
      return
    }
    const dispose = plugin.setup(this.getContext())
    this.installed.set(plugin.name, { dispose: dispose ?? undefined, plugin })
    this.getContext().store().plugin.add(plugin.name)
  }

  useScoped(plugin: DesignerPlugin): PluginDisposer {
    if (this.installed.has(plugin.name)) {
      return () => {}
    }

    this.use(plugin)
    const installed = this.installed.get(plugin.name)
    return () => {
      if (this.installed.get(plugin.name) === installed) {
        this.dispose(plugin.name)
      }
    }
  }
}
