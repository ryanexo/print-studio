import type { App } from 'vue'

import { inject } from 'vue'

import type { ErrorRuntime } from '@/components/error-fallback/core'
import type { DesignerEventMap, TypedEventBus } from '@/core/events'
import type { Rect } from '@/core/geometry'
import type { ElementNode } from '@/core/types'
import type { ZIndexService } from '@/core/z-index'
import type { EditorStore } from '@/designer/stores/editor-store'

import { installBrowserErrors } from '@/components/error-fallback/browser'
import { installVueErrors } from '@/components/error-fallback/vue'
import { ZIndexKey } from '@/composables/use-z-index'
import { elementRegistry } from '@/core/element-registry'
import { getEventBus } from '@/core/events'
import { CommandRegistry } from '@/designer/commands/command-registry'
import { installBuiltinPlugins } from '@/designer/plugins/builtins'
import { getErrorRuntime } from '@/designer/plugins/error-handling'
import { ExtensionPointRegistry } from '@/designer/plugins/extension-points'
import { PluginManager } from '@/designer/plugins/plugin-manager'
import { PreferenceStorageRegistry } from '@/designer/services/preference-storage'
import { useEditorStore } from '@/designer/stores/editor-store'
import { TemplateLibraryRegistry } from '@/designer/template-library/registry'
import { GuideRegistry } from '@/designer/tutorials/guide-registry'
import { registerBuiltinGuideTargets } from '@/designer/tutorials/guide-targets'
import { parserRegistry } from '@/parser'
import { createBrowserOutput } from '@/runtime/browser-output'

import type { EditorRuntimeOptions } from './editor-runtime'

import { createEditorRuntime, EditorContextKey } from './editor-runtime'

export { EditorContextKey } from './editor-runtime'

/** 选中集快照：当前选中元素的 ID、数据与几何信息。 */
export interface SelectionSnapshot {
  /** 选区联合包围盒（页面坐标系），无选中时为 null。 */
  bounds: null | Rect
  /** 选中元素 ID 列表。 */
  ids: string[]
  /** 选中元素节点数据。 */
  nodes: ElementNode[]
  /** 主选中元素（多选时为第一个），无选中时为 null。 */
  primary: ElementNode | null
}

/**
 * 编辑器上下文（EditorContext）：访问状态、事件、命令、插件和注册表的统一运行时入口。
 *
 * 聚合事件总线、命令注册表、插件管理器与各注册中心（元素、解析器、模板库、教程目标），
 * 并提供惰性 store 访问与选中集读取。设计器启动时创建并 provide 给组件树；
 * 扩展通过 `context.store()` 读取状态，通过 `getSelection()` 读取当前选中元素。
 */
export interface EditorContext {
  /** 设计器实例的类名前缀。 */
  readonly classPrefix?: string
  /** 命令注册表（快捷键 / 菜单 / 编程调用的统一分发层）。 */
  readonly commands: CommandRegistry
  /** 释放上下文持有的资源（视图、插件、输出与 store）；仅由运行时创建的上下文提供。 */
  dispose?(): void
  /** 元素注册中心（复用既有单例）。 */
  readonly elements: typeof elementRegistry
  /** 全局错误运行时（异常兜底唯一出口；展示规则见 plugins/error-handling）。 */
  readonly errors: ErrorRuntime
  /** 全局事件总线（强类型，事件名为 `<域>:<动作>`，支持 `'*'` 通配）。 */
  readonly events: TypedEventBus<DesignerEventMap>
  /** 稳定的、带 API 版本的扩展点注册中心。 */
  readonly extensions: ExtensionPointRegistry
  /** 读取当前选中元素集合的快照，供扩展与门面使用。 */
  getSelection(): SelectionSnapshot
  /** 教程和宿主扩展共享的语义目标注册中心。 */
  readonly guides: GuideRegistry
  /** 浏览器输出运行时（预览、打印与资源跟踪）；由运行时创建的上下文提供。 */
  output?: ReturnType<typeof createBrowserOutput>
  /** 解析器注册中心（复用既有单例）。 */
  readonly parsers: typeof parserRegistry
  /** 插件管理器（插件式扩展的安装与卸载）。 */
  readonly plugins: PluginManager
  /** 界面偏好存储注册表（键值读写与订阅）。 */
  readonly preferences: PreferenceStorageRegistry
  /** 设计器视图根元素读取器；视图挂载后可用。 */
  root?: () => HTMLElement | undefined
  /** 惰性获取编辑器 store（state 的唯一权威来源）。 */
  store(): EditorStore
  /** 模板库注册表（文件 > 模板库的来源聚合，可注册远程来源）。 */
  readonly templateLibrary: TemplateLibraryRegistry
  /** 安装插件（等价于 `plugins.use`）。 */
  readonly use: PluginManager['use']
  /** 层级服务（画布元素层级分配）。 */
  readonly zIndex: ZIndexService
}

let singleton: EditorContext | null = null

/**
 * 创建编辑器上下文并立即安装内置插件。
 *
 * 适合在 Vue 组件或组合式函数中自建上下文（如 `<PrintDesigner>` 的默认行为）；
 * 组件树之外的共享实例可改用 {@link installDesigner}。
 *
 * @param options - 运行时配置项，见 {@link EditorRuntimeOptions}。
 * @returns 新的编辑器上下文；调用方经 `context.dispose?.()` 释放资源。
 *
 * @example
 * ```ts
 * import { createEditorContext, useDesigner } from '@printstack/print-studio/vue'
 *
 * const context = createEditorContext({ storage: false })
 * const studio = useDesigner({ context })
 * ```
 */
export function createEditorContext(
  options: EditorRuntimeOptions = {},
): EditorContext {
  return createEditorRuntime(options, installBuiltinPlugins)
}

/** 获取全局 context 单例；不存在时创建基础上下文（注册表与错误运行时就绪）并设为单例。 */
export function getEditorContext(): EditorContext {
  if (singleton) {
    return singleton
  }
  const events = getEventBus()
  const extensions = new ExtensionPointRegistry()
  const guides = new GuideRegistry()
  // 注册表 / 管理器经惰性 thunk 反向引用 ctx：run(ctx) 与 setup(ctx) 收到完整上下文
  const preferences = new PreferenceStorageRegistry()
  const errors = getErrorRuntime()
  const ctx: EditorContext = {
    commands: new CommandRegistry(() => ctx, events),
    elements: elementRegistry,
    errors,
    events,
    extensions,
    getSelection: () => {
      const editor = useEditorStore()
      const nodes = editor.selection.nodes
      return {
        bounds: editor.selection.bounds,
        ids: [...editor.selection.ids],
        nodes,
        primary: editor.selection.primary,
      }
    },
    guides,
    parsers: parserRegistry,
    plugins: new PluginManager(() => ctx),
    preferences,
    store: () => useEditorStore(),
    templateLibrary: new TemplateLibraryRegistry(),
    get use() {
      return ctx.plugins.use.bind(ctx.plugins)
    },
    get zIndex() {
      return ctx.store().zIndex
    },
  }
  registerBuiltinGuideTargets(ctx)
  singleton = ctx
  return ctx
}

/**
 * 设计器安装入口：创建上下文并设为全局单例、provide 给组件树，装配全局错误兜底
 * 与内置插件（事件绑定 + 内置命令），dev 模式下挂 `window.__designer`
 * 供控制台调试与扩展开发。
 *
 * @param app - Vue 应用实例。
 * @param options - 运行时配置项，见 {@link EditorRuntimeOptions}。
 * @returns 创建的编辑器上下文。
 */
export function installDesigner(
  app: App,
  options: EditorRuntimeOptions = {},
): EditorContext {
  const ctx = createEditorRuntime(options)
  singleton = ctx
  ctx.store().config.configure(options)
  app.provide(EditorContextKey, ctx)
  app.provide(ZIndexKey, ctx.zIndex)
  // 全局兜底装配：Vue 组件树错误 + 浏览器未捕获异常 / 未处理的 rejection
  // 统一汇入错误运行时（展示策略由 errorHandlingPlugin 的规则决定）
  installVueErrors(app, ctx.errors)
  installBrowserErrors(ctx.errors)
  // 内置能力以插件形式安装（顺序：错误兜底 → 事件绑定 → 内置命令 → …）
  installBuiltinPlugins(ctx)
  if (import.meta.env.DEV) {
    ;(window as unknown as Record<string, unknown>).__designer = ctx
  }
  return ctx
}

/**
 * 组件内获取编辑器上下文：优先读取组件树 provide 的实例（便于测试替换），
 * 缺省回落全局单例。
 *
 * @returns 当前生效的 {@link EditorContext}。
 *
 * @example
 * ```ts
 * const ctx = useEditorContext()
 * const { ids } = ctx.getSelection()
 * ```
 */
export function useEditorContext(): EditorContext {
  return inject(EditorContextKey, null) ?? getEditorContext()
}
