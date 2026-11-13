/**
 * 插件契约：设计器一切可扩展能力的统一安装单元。
 * 插件拿到 EditorContext 后可自由组合：监听事件、注册命令、注册元素/解析器、
 * 读写全局状态；返回的清理函数在插件卸载时执行，保证可插拔、可热替换。
 */

import type { ElementDefinition } from '@/core/element-registry'
import type { EditorContext } from '@/designer/context/editor-context'
import type { PluginLocale } from '@/locales/plugin-locales'

import type { PluginContext } from './plugin-context'

/** 清理函数：解绑监听、注销命令等；插件 dispose 时按注册逆序调用 */
export type PluginDisposer = () => void

/** 在文档反序列化前提供纯数据资源，不依赖已创建的编辑器上下文。 */
export interface PluginResources {
  elements(): ElementDefinition[]
  locales?: PluginLocale[]
}

export interface DesignerPluginFactory<Options> {
  createPlugin(options?: Options): PluginInput
}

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
  | 'rendering'
  | 'templates'
  | 'ui'

export interface PluginManifest {
  apiVersion: '1.0'
  /** 除自身命令外，可执行的宿主命令 ID。 */
  commands?: string[]
  dependencies?: PluginDependency[]
  description?: string
  id: string
  permissions?: PluginPermission[]
  version: string
}

export interface PluginDependency {
  id: string
  optional?: boolean
  version?: string
}

export interface PluginDefinition {
  manifest: PluginManifest
  setup(
    context: PluginContext,
  ): PluginDisposer | Promise<PluginDisposer | void> | void
}

export type PluginFunction = ((
  context: PluginContext,
) => PluginDisposer | Promise<PluginDisposer | void> | void) & {
  manifest?: PluginManifest
}

export type PluginInput = DesignerPlugin | PluginDefinition | PluginFunction

export interface LazyPlugin {
  load(): Promise<PluginDefinition | { default: PluginDefinition }>
  manifest: PluginManifest
}

export type PluginStatus =
  | 'disabled'
  | 'disabling'
  | 'enabled'
  | 'enabling'
  | 'failed'
  | 'installed'
  | 'loading'

export function definePlugin(plugin: PluginDefinition): PluginDefinition {
  return plugin
}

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
