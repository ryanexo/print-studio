import { shallowRef } from 'vue'

import type { PluginContext } from './plugin-context'
import type { PluginDisposer, PluginPermission } from './types'

export const PLUGIN_API_VERSION = '1.0' as const

export type ExtensionKind =
  'button' | 'data' | 'hook' | 'menu' | 'override' | 'slot' | 'tab'

export interface ExtensionOwner {
  readonly context: PluginContext
  readonly pluginId: string
  readonly signal: AbortSignal
}

export interface ExtensionPointDefinition<T> {
  readonly apiVersion: string
  readonly id: string
  readonly kind: ExtensionKind
  readonly mount?: (value: T, owner: ExtensionOwner) => PluginDisposer
  readonly permission?: PluginPermission
  readonly validate: (value: unknown) => value is T
}

export interface ExtensionContribution<T = unknown> {
  readonly apiVersion: string
  readonly id: string
  readonly order?: number
  readonly point: string
  readonly value: T
}

export interface ExtensionEntry<T = unknown> extends ExtensionContribution<T> {
  readonly pluginId: string
}

interface RegisteredPoint {
  readonly definition: Omit<ExtensionPointDefinition<unknown>, 'mount'>
  readonly mount: (value: unknown, owner: ExtensionOwner) => PluginDisposer
}

export class ExtensionPointRegistry {
  #entries = new Map<string, ExtensionEntry>()
  #points = new Map<string, RegisteredPoint>()
  #version = shallowRef(0)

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

  list<T = unknown>(point: string): readonly ExtensionEntry<T>[] {
    void this.#version.value
    return [...this.#entries.values()]
      .filter((entry) => entry.point === point)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0)) as ExtensionEntry<T>[]
  }
}
