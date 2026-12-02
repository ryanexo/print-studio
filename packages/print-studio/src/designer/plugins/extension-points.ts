import { shallowRef } from 'vue'

import type { PluginContext } from './plugin-context'
import type { PluginDisposer, PluginPermission } from './types'

/** 当前插件 API 版本：扩展点定义与投稿的 `apiVersion` 须与其一致。 */
export const PLUGIN_API_VERSION = '1.0' as const

/** 扩展点的挂载形态分类。 */
export type ExtensionKind =
  'button' | 'data' | 'hook' | 'menu' | 'override' | 'slot' | 'tab'

/** 扩展点投稿者信息：投稿与挂载时携带。 */
export interface ExtensionOwner {
  /** 投稿插件的上下文。 */
  readonly context: PluginContext
  /** 投稿插件的清单 id。 */
  readonly pluginId: string
  /** 插件作用域中止信号，插件卸载时中止。 */
  readonly signal: AbortSignal
}

/** 扩展点定义：声明投稿的校验、所需权限与挂载方式。 */
export interface ExtensionPointDefinition<T> {
  /** 面向的扩展点 API 版本。 */
  readonly apiVersion: string
  /** 扩展点唯一 ID，如 `'designer.panels'`。 */
  readonly id: string
  /** 扩展点挂载形态。 */
  readonly kind: ExtensionKind
  /** 挂载投稿值；返回清理函数，投稿移除时执行。 */
  readonly mount?: (value: T, owner: ExtensionOwner) => PluginDisposer
  /** 投稿此扩展点所需的插件权限。 */
  readonly permission?: PluginPermission
  /** 校验投稿值是否合法。 */
  readonly validate: (value: unknown) => value is T
}

/** 对扩展点的一次投稿：校验通过后挂载进宿主。 */
export interface ExtensionContribution<T = unknown> {
  /** 面向的扩展点 API 版本。 */
  readonly apiVersion: string
  /** 投稿在扩展点内的唯一 ID。 */
  readonly id: string
  /** 排序权重；`list` 按 `order` 从小到大排列，缺省为 `0`。 */
  readonly order?: number
  /** 目标扩展点 ID。 */
  readonly point: string
  /** 投稿值。 */
  readonly value: T
}

/** 扩展点注册表中的投稿条目：投稿内容附投稿者插件 id。 */
export interface ExtensionEntry<T = unknown> extends ExtensionContribution<T> {
  /** 投稿插件的清单 id。 */
  readonly pluginId: string
}

/** 注册表内的扩展点登记：定义摘要与统一入口的挂载函数。 */
interface RegisteredPoint {
  /** 扩展点定义摘要（不含 `mount`，挂载统一经 {@link RegisteredPoint.mount}）。 */
  readonly definition: Omit<ExtensionPointDefinition<unknown>, 'mount'>
  /** 挂载投稿值：先经 `validate` 校验，未声明 `mount` 时为空操作。 */
  readonly mount: (value: unknown, owner: ExtensionOwner) => PluginDisposer
}

/** 扩展点注册表：管理扩展点定义与各插件的投稿，投稿挂载与移除经由此处。 */
export class ExtensionPointRegistry {
  #entries = new Map<string, ExtensionEntry>()
  #points = new Map<string, RegisteredPoint>()
  #version = shallowRef(0)

  /**
   * 投稿到扩展点：校验 API 版本与投稿 ID 唯一性后挂载。
   *
   * @returns 移除投稿的函数；投稿已被后者顶替时为空操作。
   */
  contribute<T>(
    owner: ExtensionOwner,
    contribution: ExtensionContribution<T>,
  ): PluginDisposer {
    owner.signal.throwIfAborted()
    const point = this.#points.get(contribution.point)
    if (!point || point.definition.apiVersion !== contribution.apiVersion) {
      throw new Error(
        `Unsupported extension point API: ${contribution.point}@${contribution.apiVersion}`,
      )
    }
    const key = JSON.stringify([owner.pluginId, contribution.id])
    if (!contribution.id || this.#entries.has(key)) {
      throw new Error(
        `Duplicate or invalid extension ID: ${owner.pluginId}/${contribution.id}`,
      )
    }
    const dispose = point.mount(contribution.value, owner)
    const entry = Object.freeze({ ...contribution, pluginId: owner.pluginId })
    this.#entries.set(key, entry)
    this.#version.value += 1
    return () => {
      if (this.#entries.get(key) !== entry) {
        return
      }
      this.#entries.delete(key)
      this.#version.value += 1
      dispose()
    }
  }

  /** 定义扩展点；ID 重复或非法时抛错。返回移除函数，仍有投稿时抛错。 */
  define<T>(definition: ExtensionPointDefinition<T>): PluginDisposer {
    if (!definition.id || this.#points.has(definition.id)) {
      throw new Error(`Duplicate or invalid extension point: ${definition.id}`)
    }
    const point: RegisteredPoint = {
      definition: Object.freeze({ ...definition, mount: undefined }),
      mount: (value, owner) => {
        if (!definition.validate(value)) {
          throw new Error(
            `Invalid contribution for extension point: ${definition.id}`,
          )
        }
        return definition.mount?.(value, owner) ?? (() => {})
      },
    }
    this.#points.set(definition.id, point)
    return () => {
      if (this.list(definition.id).length) {
        throw new Error(`Extension point is still in use: ${definition.id}`)
      }
      this.#points.delete(definition.id)
    }
  }

  /** 读取扩展点定义摘要（API 版本、ID、形态、权限）；扩展点不存在时抛错。 */
  describe(
    id: string,
  ): Readonly<
    Pick<
      ExtensionPointDefinition<unknown>,
      'apiVersion' | 'id' | 'kind' | 'permission'
    >
  > {
    const point = this.#points.get(id)
    if (!point) {
      throw new Error(`Unknown extension point: ${id}`)
    }
    const { apiVersion, id: pointId, kind, permission } = point.definition
    return Object.freeze({ apiVersion, id: pointId, kind, permission })
  }

  /** 列出扩展点的全部投稿条目，按 `order` 从小到大排列。 */
  list<T = unknown>(point: string): readonly ExtensionEntry<T>[] {
    void this.#version.value
    return [...this.#entries.values()]
      .filter((entry) => entry.point === point)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0)) as ExtensionEntry<T>[]
  }
}
