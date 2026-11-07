/**
 * 全局编辑器上下文（EditorContext）：扩展体系的总入口。
 *
 * 聚合事件总线、命令注册表、插件管理器与既有注册表（元素/解析器/舞台服务），
 * 并提供惰性 store 访问与选中集门面。设计器启动时经 installDesigner() 创建单例
 * 并 provide 给组件树；插件与控制台（window.__designer）直接持用同一实例。
 *
 * 设计要点：
 * - 单例 + provide 双通道：组件内 useEditorContext() 走 inject（可测试替换），
 *   非组件环境（如其他模块 / 控制台）走 getEditorContext()；
 * - store() 为惰性访问器：context 创建时不依赖 Pinia 是否就绪；
 * - getSelection() 显式暴露"当前选中元素"的全局读取门面（ids/nodes/bounds/primary）。
 */

import type { App, InjectionKey } from 'vue'

import {
  createPinia,
  disposePinia,
  getActivePinia,
  setActivePinia,
} from 'pinia'
import { hasInjectionContext, inject } from 'vue'

import type { ErrorRuntime } from '@/components/error-fallback/core'
import type { DesignerEventMap, TypedEventBus } from '@/core/events'
import type { Rect } from '@/core/geometry'
import type { RuntimeConfigOptions } from '@/core/runtime-config'
import type { ElementNode } from '@/core/types'
import type { ZIndexService } from '@/core/z-index'
import type { DocumentStoreOptions } from '@/designer/stores/document-store'
import type { EditorStore } from '@/designer/stores/editor-store'
import type { RegistryOptions } from '@/runtime/registries'

import { installBrowserErrors } from '@/components/error-fallback/browser'
import { createErrorRuntime } from '@/components/error-fallback/core'
import { installVueErrors } from '@/components/error-fallback/vue'
import { ZIndexKey } from '@/composables/use-z-index'
import { elementRegistry } from '@/core/element-registry'
import { TypedEventBus as EventBus, getEventBus } from '@/core/events'
import { CommandRegistry } from '@/designer/commands/command-registry'
import { installBuiltinPlugins } from '@/designer/plugins/builtins'
import { getErrorRuntime } from '@/designer/plugins/error-handling'
import { PluginManager } from '@/designer/plugins/plugin-manager'
import { bindEditorElements } from '@/designer/services/editor-resources'
import { bindStageService } from '@/designer/services/stage-service'
import {
  defineEditorStore,
  useEditorStore,
} from '@/designer/stores/editor-store'
import { parserRegistry } from '@/parser'
import { createBrowserOutput } from '@/runtime/browser-output'
import { createRegistries } from '@/runtime/registries'

export interface SelectionSnapshot {
  /** 选区联合包围盒（页面坐标系），无选中时为 null */
  bounds: null | Rect
  ids: string[]
  nodes: ElementNode[]
  /** 主选中元素（多选时为第一个），无选中时为 null */
  primary: ElementNode | null
}

export interface EditorContext {
  /** 命令注册表（快捷键 / 菜单 / 编程调用的统一分发层） */
  readonly commands: CommandRegistry
  dispose?(): void
  /** 元素注册中心（复用既有单例） */
  readonly elements: typeof elementRegistry
  /** 全局错误运行时（异常兜底唯一出口；展示规则见 plugins/error-handling） */
  readonly errors: ErrorRuntime
  /** 全局事件总线（强类型，支持 '*' 通配） */
  readonly events: TypedEventBus<DesignerEventMap>
  /** 当前选中集快照（响应式数据的当前值，供扩展读取） */
  getSelection(): SelectionSnapshot
  output?: ReturnType<typeof createBrowserOutput>
  /** 解析器注册中心（复用既有单例） */
  readonly parsers: typeof parserRegistry
  /** 插件管理器（插件式扩展的安装与卸载） */
  readonly plugins: PluginManager
  root?: () => HTMLElement | undefined
  /** 惰性获取编辑器 store（state 的唯一权威来源） */
  store(): EditorStore
  readonly zIndex: ZIndexService
}

let singleton: EditorContext | null = null

export const EditorContextKey: InjectionKey<EditorContext> =
  Symbol('editor-context')

export function createEditorContext(
  options: Omit<DocumentStoreOptions, 'elements' | 'parsers'> &
    RegistryOptions &
    RuntimeConfigOptions = {},
): EditorContext {
  // 创建 store 会把编辑器私有 pinia 置为活动实例：组件语境（可 inject）无现场
  // 可恢复，置回 undefined 即可；模块语境则保存并在 finally 中恢复原现场。
  const previousPinia = hasInjectionContext() ? undefined : getActivePinia()
  const pinia = createPinia()
  const events = new EventBus<DesignerEventMap>()
  const errors = options.errors ?? createErrorRuntime()
  const output = createBrowserOutput()
  const registries = createRegistries(options)
  const useStore = defineEditorStore({
    ...options,
    ...registries,
    errors,
    persistPreferences: options.persistPreferences ?? false,
    storage: options.storage ?? false,
  })
  const store = useStore(pinia)
  bindEditorElements(store, registries.elements)
  bindStageService(store)
  store.config.configure(options)
  let disposed = false
  const ctx: EditorContext = {
    commands: new CommandRegistry(() => ctx, events),
    dispose() {
      if (disposed) {
        return
      }
      ctx.plugins.disposeAll()
      output.dispose()
      events.offAll()
      disposePinia(pinia)
      disposed = true
    },
    elements: registries.elements,
    errors,
    events,
    getSelection() {
      return {
        bounds: store.selection.bounds,
        ids: [...store.selection.ids],
        nodes: store.selection.nodes,
        primary: store.selection.primary,
      }
    },
    output,
    parsers: registries.parsers,
    plugins: new PluginManager(() => ctx),
    store() {
      if (disposed) {
        throw new Error('Designer has been disposed')
      }
      return store
    },
    get zIndex() {
      return store.zIndex
    },
  }
  try {
    installBuiltinPlugins(ctx)
  } catch (error) {
    ctx.dispose?.()
    throw error
  } finally {
    setActivePinia(previousPinia)
  }
  return ctx
}

/** 取全局 context 单例（不存在则创建；插件安装见 installDesigner / installBuiltinPlugins） */
export function getEditorContext(): EditorContext {
  if (singleton) {
    return singleton
  }
  const events = getEventBus()
  // 注册表 / 管理器经惰性 thunk 反向引用 ctx：run(ctx) 与 setup(ctx) 收到完整上下文
  const ctx: EditorContext = {
    commands: new CommandRegistry(() => ctx, events),
    elements: elementRegistry,
    errors: getErrorRuntime(),
    events,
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
    parsers: parserRegistry,
    plugins: new PluginManager(() => ctx),
    store: () => useEditorStore(),
    get zIndex() {
      return ctx.store().zIndex
    },
  }
  singleton = ctx
  return ctx
}

/**
 * 设计器安装入口：创建 context 单例、provide 给组件树、安装内置插件
 * （事件绑定 + 内置命令），并在 dev 模式挂 window.__designer 供控制台调试与
 * 扩展开发。在 main.ts 的 app.use(pinia) 之后调用。
 */
export function installDesigner(
  app: App,
  options: RuntimeConfigOptions = {},
): EditorContext {
  const ctx = getEditorContext()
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

/** 组件内取 context：优先 inject（可测试替换），兜底全局单例 */
export function useEditorContext(): EditorContext {
  return inject(EditorContextKey, null) ?? getEditorContext()
}
