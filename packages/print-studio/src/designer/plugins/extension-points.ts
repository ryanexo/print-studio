import { shallowRef } from 'vue'

import type {
  ExtensionContribution,
  ExtensionEntry,
  ExtensionOwner,
  ExtensionPointDefinition,
} from './extension-contract'
import type { PluginDisposer } from './types'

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
