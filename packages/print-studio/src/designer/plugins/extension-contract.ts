import type { PluginContext } from './plugin-contract'
import type { PluginDisposer, PluginPermission } from './types'

/** 当前插件 API 版本：扩展点定义与投稿的 `apiVersion` 须与其一致。 */
export const PLUGIN_API_VERSION = '1.0' as const

/** 扩展点的挂载形态分类。 */
export type ExtensionKind = 'button' | 'data' | 'hook' | 'menu' | 'override'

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
  /** 扩展点唯一 ID，如 `'designer.tool.hint'`。 */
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
