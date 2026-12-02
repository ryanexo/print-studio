import { shallowRef } from 'vue'
/**
 * 命令注册表：命令的唯一存放处，提供注册 / 注销 / 替换 / 查找 / 执行，
 * 并把生命周期广播为事件（command:* / commands:changed）。
 * 同 id 重复注册 = 整条替换，内置命令可被覆盖重写。
 */

import type { DesignerEventMap, TypedEventBus } from '../../core/events'
import type { EditorContext } from '../context/editor-context'
import type { CommandDefinition, CommandGroup } from './types'

import { getEventBus } from '../../core/events'
import { trans } from '../../locales/runtime'

/** 注册表内的命令登记：当前定义与被替换的前一登记，构成同 id 替换链。 */
interface CommandRegistration {
  /** 当前生效的命令定义。 */
  definition: CommandDefinition
  /** 被本登记替换的前一登记；本登记移除时恢复。 */
  previous?: CommandRegistration
}

/**
 * 命令注册表：注册、查找与执行命令，是快捷键、菜单与编程调用的统一执行入口。
 *
 * - 同 id 重复注册整条替换，scoped 注册可在卸载时恢复安装前的定义；
 * - 执行时发射 `command:before` / `command:after` / `command:error`，
 *   注册变化发射 `commands:changed`；
 * - 查询方法可被响应式 computed 追踪，注册变化即时反映到菜单。
 *
 * @example
 * ```ts
 * const registry = new CommandRegistry(() => ctx)
 * registry.register({ id: 'order:export', title: '导出订单', run })
 * await registry.dispatch('order:export')
 * ```
 */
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

  /** 执行命令并把异常按 `command` 来源汇入 `ctx.errors` 统一收集，快捷键、菜单等入口用此免自行捕获。 */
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

  /** 按 id 读取命令定义；未注册返回 `undefined`。 */
  get(id: string): CommandDefinition | undefined {
    this.trackVersion()
    return this.commands.get(id)?.definition
  }

  /** 查询命令是否已注册。 */
  has(id: string): boolean {
    this.trackVersion()
    return this.commands.has(id)
  }

  /** 全部已注册命令的 id 列表（注册顺序）。 */
  ids(): string[] {
    this.trackVersion()
    return [...this.commands.keys()]
  }

  /**
   * 同步执行命令：未注册时发 `command:unknown` 并抛错；命中时依次发射
   * `command:before` / `command:after`，执行异常发射 `command:error` 后原样上抛。
   * 返回 `run` 的返回值（Promise 原样透传，对应事件在结算时发射）。
   */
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

  /** 批量注册命令；同 id 已存在时整条替换，完成后统一广播变化。 */
  registerAll(definitions: CommandDefinition[]): void {
    for (const definition of definitions) {
      this.commands.set(definition.id, { definition })
    }
    this.touch()
  }

  /**
   * 注册一组兜底命令：同 id 已有命令时挂在替换链末端，既有命令移除后自动补位。
   * 用于视图晚于插件装配时，把默认命令置于既有插件覆盖之下。
   * 返回恢复函数，调用后从替换链中摘除本组命令并还原安装前状态。
   */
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

  /** 安装一组命令并返回卸载函数：卸载时移除本次安装的命令；同 id 已被再次覆盖的条目仅从替换链中摘除，保留覆盖者并恢复安装前的定义。 */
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
