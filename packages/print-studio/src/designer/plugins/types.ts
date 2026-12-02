/**
 * 插件契约：设计器一切可扩展能力的统一安装单元。
 *
 * - 业务插件实现 {@link PluginDefinition}：manifest 声明标识、版本与权限，
 *   `setup(ctx)` 接收 {@link PluginContext}，在其中注册能力并返回清理函数。
 * - 内置插件使用 {@link DesignerPlugin}：setup 直接接收编辑器上下文，由宿主装配层安装。
 *
 * 清理函数在插件停用或卸载时按注册逆序执行，保证插件可插拔、可热替换。
 */

import type { EditorContext } from '../context/editor-context'
import type { PluginContext } from './plugin-context'

export type { PluginResources } from '../../runtime/registries'

/** 清理函数：解绑监听、注销命令等；插件 dispose 时按注册逆序调用 */
export type PluginDisposer = () => void

/** 插件工厂：按选项创建插件实例，供 `plugins.use(factory, options)` 装配。 */
export interface DesignerPluginFactory<Options> {
  /**
   * 按选项创建插件实例。
   *
   * @param options - 装配时传入的选项。
   * @returns 插件实例。
   */
  createPlugin(options?: Options): PluginInput
}

/**
 * 插件权限：PluginContext 各能力按清单 `permissions` 放行，未声明的访问抛错。
 *
 * 全集为 `canvas / commands / data / document:read / document:write / events /
 * locales / panels / preferences / printing / rendering / templates / ui`。
 */
export type PluginPermission =
  | 'canvas'
  | 'commands'
  | 'data'
  | 'document:read'
  | 'document:write'
  | 'events'
  | 'locales'
  | 'panels'
  | 'preferences'
  | 'printing'
  | 'rendering'
  | 'templates'
  | 'ui'

/** 插件清单：声明插件标识、版本、API 版本、权限与依赖。 */
export interface PluginManifest {
  /** 面向的宿主插件 API 版本。 */
  apiVersion: '1.0'
  /** 除自身命令外，可执行的宿主命令 ID。 */
  commands?: string[]
  /** 依赖的其他插件；启用前校验依赖已启用且版本匹配。 */
  dependencies?: PluginDependency[]
  /** 可选描述（调试 / 文档展示）。 */
  description?: string
  /** 全局唯一稳定标识，如 `'my-company:order-tools'`。 */
  id: string
  /** 声明需要的权限；未声明的能力访问会抛错。 */
  permissions?: PluginPermission[]
  /** 插件版本（语义化版本号）。 */
  version: string
}

/** 插件依赖声明：启用前按此校验依赖插件的安装与启用状态。 */
export interface PluginDependency {
  /** 依赖插件的 ID。 */
  id: string
  /** 可选依赖缺失时跳过校验。 */
  optional?: boolean
  /** 要求依赖插件的精确版本；不一致时启用失败。 */
  version?: string
}

/** 业务插件定义：manifest 声明元信息，setup 注册能力并返回清理函数。 */
export interface PluginDefinition {
  /** 插件清单。 */
  manifest: PluginManifest
  /**
   * 安装钩子：在 `setup` 中注册命令、监听事件、登记清理函数。
   *
   * @returns 清理函数，插件停用或卸载时执行。
   */
  setup(
    context: PluginContext,
  ): PluginDisposer | Promise<PluginDisposer | void> | void
}

/** 函数形态的插件定义：setup 函数附带 `manifest` 属性。 */
export type PluginFunction = {
  /** 插件清单，声明插件 ID、版本、依赖与权限。 */
  manifest: PluginManifest
} & ((
  context: PluginContext,
) => PluginDisposer | Promise<PluginDisposer | void> | void)

/** 插件管理器接受的插件输入形态。 */
export type PluginInput = DesignerPlugin | PluginDefinition | PluginFunction

/** 懒加载插件：安装时只登记清单，首次启用时调用 `load` 加载定义。 */
export interface LazyPlugin {
  /** 加载插件定义，可返回定义本身或 `{ default: PluginDefinition }` 模块。 */
  load(): Promise<PluginDefinition | { default: PluginDefinition }>
  /** 安装时声明的清单；加载后的清单必须与之一致。 */
  manifest: PluginManifest
}

/** 插件生命周期状态：`installed`（已安装未启用）→ `enabling` / `loading` → `enabled`；停用走 `disabling` → `disabled`，安装或启用失败为 `failed`。 */
export type PluginStatus =
  | 'disabled'
  | 'disabling'
  | 'enabled'
  | 'enabling'
  | 'failed'
  | 'installed'
  | 'loading'

/**
 * 类型恒等函数：为插件定义提供完整类型推断与校验。
 *
 * @param plugin - 插件定义。
 * @returns 原样返回的插件定义。
 *
 * @example
 * ```ts
 * import { definePlugin } from '@printstack/print-studio'
 *
 * const myPlugin = definePlugin({
 *   manifest: {
 *     apiVersion: '1.0',
 *     id: 'my-company:order-tools',
 *     version: '1.0.0',
 *     permissions: ['commands', 'events'],
 *   },
 *   setup(ctx) {
 *     return ctx.events.on('selection:changed', (payload) => {
 *       console.log(payload.primary)
 *     })
 *   },
 * })
 * ```
 */
export function definePlugin(plugin: PluginDefinition): PluginDefinition {
  return plugin
}

/** 内置插件：setup 直接接收编辑器上下文，由宿主装配层通过 `trustHostPlugin` 登记后安装。 */
export interface DesignerPlugin {
  /** 可选描述（调试 / 文档展示） */
  description?: string
  /** 全局唯一名称，如 'my-company:autosync'；重复安装同一名称会被跳过 */
  name: string
  /**
   * 安装钩子。可返回清理函数：
   * ```ts
   * setup(ctx) {
   *   const off = ctx.events.on('selection:changed', payload => { ... })
   *   ctx.commands.register({ id: 'my.cmd', title: '我的命令', run: () => {} })
   *   return off
   * }
   * ```
   */
  setup: (ctx: EditorContext) => PluginDisposer | void
}
