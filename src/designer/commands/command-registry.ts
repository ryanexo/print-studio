/**
 * 命令注册表：命令的唯一存放处。注册 / 注销 / 替换 / 查找 / 执行，
 * 并把生命周期广播为事件（command:* / commands:changed）。
 *
 * 设计要点：
 * - 同 id 重复注册 = 整条替换（可替换性：内置命令可被覆盖重写）；
 * - matchShortcut 把 KeyboardEvent 翻译成命令，设计器外壳不再硬编码按键；
 * - version 为 shallowRef：菜单 computed 依赖它，运行时注册的命令即时出现在菜单。
 */

import { shallowRef } from 'vue'

import type { DesignerEventMap, TypedEventBus } from '@/core/events'
import type { EditorContext } from '@/designer/context/editor-context'

import { getEventBus } from '@/core/events'
import { matchesShortcut } from '@/core/keyboard'

import type { CommandDefinition, CommandGroup } from './types'

export class CommandRegistry {
  private bus: TypedEventBus<DesignerEventMap>
  private commands = new Map<string, CommandDefinition>()
  private getContext: () => EditorContext
  /** 注册表版本号：注册/注销时自增，供响应式菜单依赖 */
  private version = shallowRef(0)

  constructor(
    getContext: () => EditorContext,
    bus: TypedEventBus<DesignerEventMap> = getEventBus(),
  ) {
    this.getContext = getContext
    this.bus = bus
  }

  /** 某菜单分组的命令（order 升序，同序按 id）——菜单栏据此渲染 */
  byGroup(group: CommandGroup): CommandDefinition[] {
    this.trackVersion()

    return [...this.commands.values()]
      .filter((command) => command.group === group)
      .sort(
        (a, b) =>
          (a.order ?? 100) - (b.order ?? 100) || a.id.localeCompare(b.id),
      )
  }

  /**
   * 执行命令。返回是否成功找到并执行（未命中不抛错，发 command:unknown 事件）。
   * 执行异常被捕获并广播 command:error，不打断调用方。
   */
  async execute(id: string, ...args: unknown[]): Promise<boolean> {
    const command = this.commands.get(id)
    if (!command) {
      this.bus.emit('command:unknown', { id })
      console.warn(`[command] 未注册的命令: ${id}`)
      return false
    }
    this.bus.emit('command:before', { args, id })
    try {
      await command.run(this.getContext(), ...args)
      this.bus.emit('command:after', { args, id })
      return true
    } catch (error) {
      this.bus.emit('command:error', { error, id })
      console.error(`[command] ${id} 执行失败`, error)
      return false
    }
  }

  get(id: string): CommandDefinition | undefined {
    return this.commands.get(id)
  }

  has(id: string): boolean {
    return this.commands.has(id)
  }

  ids(): string[] {
    return [...this.commands.keys()]
  }

  /** 全部命令（按 id 排序，稳定输出） */
  list(): CommandDefinition[] {
    this.trackVersion()

    return [...this.commands.values()].sort((a, b) => a.id.localeCompare(b.id))
  }

  /** 匹配触发键盘事件的命令（先注册者优先） */
  matchShortcut(event: KeyboardEvent): CommandDefinition | undefined {
    for (const command of this.commands.values()) {
      let shortcuts: string[] = []
      if (typeof command.shortcut === 'string') {
        shortcuts = [command.shortcut]
      } else if (Array.isArray(command.shortcut)) {
        shortcuts = command.shortcut
      }
      if (shortcuts.some((shortcut) => matchesShortcut(event, shortcut))) {
        return command
      }
    }
    return undefined
  }

  /** 注册命令；同 id 已存在时整条替换 */
  register(definition: CommandDefinition): void {
    this.commands.set(definition.id, definition)
    this.touch()
  }

  /** 批量注册 */
  registerAll(definitions: CommandDefinition[]): void {
    for (const definition of definitions) {
      this.commands.set(definition.id, definition)
    }
    this.touch()
  }

  /** 注销命令（插件 dispose 时使用），返回是否确实存在过 */
  unregister(id: string): boolean {
    const removed = this.commands.delete(id)
    if (removed) {
      this.touch()
    }
    return removed
  }

  private touch(): void {
    this.version.value += 1
    this.bus.emit('commands:changed', {})
  }

  /** 读取版本号以建立响应式依赖：菜单 computed 借此追踪命令的注册/注销 */
  private trackVersion(): number {
    return this.version.value
  }
}
