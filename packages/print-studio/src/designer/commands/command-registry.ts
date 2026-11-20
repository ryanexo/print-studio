import { shallowRef } from 'vue'
/**
 * 命令注册表：命令的唯一存放处。注册 / 注销 / 替换 / 查找 / 执行，
 * 并把生命周期广播为事件（command:* / commands:changed）。
 *
 * 设计要点：
 * - 同 id 重复注册 = 整条替换（可替换性：内置命令可被覆盖重写）；
 * - version 为 shallowRef：菜单 computed 依赖它，运行时注册的命令即时出现在菜单。
 */

import type { DesignerEventMap, TypedEventBus } from '@/core/events'
import type { EditorContext } from '@/designer/context/editor-context'

import { getEventBus } from '@/core/events'
import { trans } from '@/locales/runtime'

import type { CommandDefinition, CommandGroup } from './types'

interface CommandRegistration {
  definition: CommandDefinition
  previous?: CommandRegistration
}

export class CommandRegistry {
  private bus: TypedEventBus<DesignerEventMap>
  private commands = new Map<string, CommandRegistration>()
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
      .map((registration) => registration.definition)
      .filter((command) => command.group === group)
      .sort(
        (a, b) =>
          (a.order ?? 100) - (b.order ?? 100) || a.id.localeCompare(b.id),
      )
  }

  async dispatch(id: string, ...args: unknown[]): Promise<void> {
    try {
      await this.execute(id, ...args)
    } catch (error) {
      await this.getContext().errors.capture(error, {
        metadata: { commandId: id },
        source: 'command',
      })
    }
  }

  /**
   * 执行命令，未命中时发 command:unknown 并抛错。
   * 执行异常广播 command:error 后继续上抛。
   */
  async execute(id: string, ...args: unknown[]): Promise<boolean> {
    await this.invoke(id, ...args)
    return true
  }

  get(id: string): CommandDefinition | undefined {
    this.trackVersion()
    return this.commands.get(id)?.definition
  }

  has(id: string): boolean {
    this.trackVersion()
    return this.commands.has(id)
  }

  ids(): string[] {
    this.trackVersion()
    return [...this.commands.keys()]
  }

  invoke(id: string, ...args: unknown[]): unknown {
    const command = this.commands.get(id)?.definition

    try {
      if (!command) {
        this.bus.emit('command:unknown', { id })
        throw new Error(
          trans('designer.commandRegistry.unregisteredCommand', {
            commandId: id,
          }),
        )
      }

      this.bus.emit('command:before', { args, id })
      const result = command.run(this.getContext(), ...args)

      if (result instanceof Promise) {
        return result.then(
          (value) => {
            this.bus.emit('command:after', { args, id })
            return value
          },
          (error: unknown) => {
            this.bus.emit('command:error', { error, id })
            throw error
          },
        )
      }

      this.bus.emit('command:after', { args, id })
      return result
    } catch (error) {
      this.bus.emit('command:error', { error, id })
      throw error
    }
  }

  /** 全部命令（注册顺序，快捷键冲突时先注册者优先） */
  list(): CommandDefinition[] {
    this.trackVersion()

    return [...this.commands.values()].map((registration) => {
      return registration.definition
    })
  }

  /** 注册命令；同 id 已存在时整条替换 */
  register(definition: CommandDefinition): void {
    this.commands.set(definition.id, { definition })
    this.touch()
  }

  /** 批量注册 */
  registerAll(definitions: CommandDefinition[]): void {
    for (const definition of definitions) {
      this.commands.set(definition.id, { definition })
    }
    this.touch()
  }

  /** 视图晚于插件装配时，把默认命令置于既有插件覆盖之下。 */
  registerFallbackScoped(definitions: CommandDefinition[]): () => void {
    const registrations = definitions.map((definition) => {
      const registration: CommandRegistration = { definition }
      let current = this.commands.get(definition.id)
      if (!current) {
        this.commands.set(definition.id, registration)
      } else {
        while (current.previous) {
          current = current.previous
        }
        current.previous = registration
      }
      return registration
    })
    this.touch()
    return () => {
      for (const registration of [...registrations].reverse()) {
        this.removeRegistration(registration)
      }
    }
  }

  /** 安装一组命令，卸载时只恢复仍由本次安装持有的定义 */
  registerScoped(definitions: CommandDefinition[]): () => void {
    const registrations = definitions.map((definition) => {
      const registration: CommandRegistration = {
        definition,
        previous: this.commands.get(definition.id),
      }
      this.commands.set(definition.id, registration)
      return registration
    })
    this.touch()

    return () => {
      for (const registration of [...registrations].reverse()) {
        this.removeRegistration(registration)
      }
    }
  }

  /** 注销命令（插件 dispose 时使用），返回是否确实存在过 */
  unregister(id: string): boolean {
    const removed = this.commands.delete(id)
    if (removed) {
      this.touch()
    }
    return removed
  }

  private removeRegistration(registration: CommandRegistration): void {
    const id = registration.definition.id
    let current = this.commands.get(id)

    if (current === registration) {
      if (registration.previous) {
        this.commands.set(id, registration.previous)
      } else {
        this.commands.delete(id)
      }
      this.touch()
      return
    }

    while (current?.previous && current.previous !== registration) {
      current = current.previous
    }
    if (current?.previous === registration) {
      current.previous = registration.previous
    }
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
