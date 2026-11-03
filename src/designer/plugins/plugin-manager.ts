/**
 * 插件管理器：插件的安装 / 查询 / 卸载，生命周期事件广播。
 * 内置能力（事件绑定、内置命令）本身也以插件形式安装，架构自洽示范。
 */

import { getEventBus, type DesignerEventMap, type TypedEventBus } from '@/core/events'
import type { PluginDisposer, DesignerPlugin } from './types'
import type { EditorContext } from '@/designer/context/editor-context'

interface InstalledPlugin {
  plugin: DesignerPlugin
  dispose?: PluginDisposer
}

export class PluginManager {
  private installed = new Map<string, InstalledPlugin>()
  private bus: TypedEventBus<DesignerEventMap>
  private getContext: () => EditorContext

  constructor(getContext: () => EditorContext, bus: TypedEventBus<DesignerEventMap> = getEventBus()) {
    this.getContext = getContext
    this.bus = bus
  }

  /** 安装插件；同名插件已存在时跳过（幂等） */
  use(plugin: DesignerPlugin): void {
    if (this.installed.has(plugin.name)) {
      console.warn(`[plugins] 插件 ${plugin.name} 已安装，跳过重复安装`)
      return
    }
    const dispose = plugin.setup(this.getContext())
    this.installed.set(plugin.name, { plugin, dispose: dispose ?? undefined })
    this.bus.emit('plugin:registered', { name: plugin.name })
  }

  has(name: string): boolean {
    return this.installed.has(name)
  }

  /** 已安装插件名称（按安装顺序） */
  list(): string[] {
    return [...this.installed.keys()]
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
    }
    catch (error) {
      console.error(`[plugins] 插件 ${name} 清理失败`, error)
    }
    this.bus.emit('plugin:disposed', { name })
    return true
  }

  /** 卸载全部插件（按安装逆序） */
  disposeAll(): void {
    for (const name of [...this.installed.keys()].reverse()) {
      this.dispose(name)
    }
  }
}
