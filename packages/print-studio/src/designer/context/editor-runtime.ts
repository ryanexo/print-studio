import type { InjectionKey } from 'vue'

import {
  createPinia,
  disposePinia,
  getActivePinia,
  setActivePinia,
} from 'pinia'
import { hasInjectionContext } from 'vue'

import type { DesignerEventMap } from '@/core/events'
import type { RuntimeConfigOptions } from '@/core/runtime-config'
import type { PluginPolicy } from '@/designer/plugins/plugin-manager'
import type { DocumentStoreOptions } from '@/designer/stores/document-store'
import type { RegistryOptions } from '@/runtime/registries'

import { createErrorRuntime } from '@/components/error-fallback/core'
import { resolveClassPrefix } from '@/core/bem'
import { TypedEventBus } from '@/core/events'
import { CommandRegistry } from '@/designer/commands/command-registry'
import { installDomainPlugins } from '@/designer/plugins/domain-builtins'
import { ExtensionPointRegistry } from '@/designer/plugins/extension-points'
import { PluginManager } from '@/designer/plugins/plugin-manager'
import {
  bindEditorElements,
  bindEditorErrors,
} from '@/designer/services/editor-resources'
import {
  createLocalPreferenceStorage,
  PreferenceStorageRegistry,
} from '@/designer/services/preference-storage'
import { bindStageService } from '@/designer/services/stage-service'
import { defineEditorStore } from '@/designer/stores/editor-store'
import { TemplateLibraryRegistry } from '@/designer/template-library/registry'
import { GuideRegistry } from '@/designer/tutorials/guide-registry'
import { registerBuiltinGuideTargets } from '@/designer/tutorials/guide-targets'
import { builtinElements } from '@/elements'
import { createBrowserOutput } from '@/runtime/browser-output'
import { createRegistries } from '@/runtime/registries'

import type { EditorContext } from './editor-context'

import { disposeEditorView } from './editor-view'

/** 编辑器上下文的 provide / inject 键。 */
export const EditorContextKey: InjectionKey<EditorContext> =
  Symbol('editor-context')

/**
 * 编辑器运行时配置项：文档存储选项（不含元素 / 解析器注册表）、注册表与渲染配置。
 * `pluginPolicy` 为宿主授予业务插件的最大权限。
 */
export type EditorRuntimeOptions = Omit<
  DocumentStoreOptions,
  'elements' | 'parsers'
> &
  RegistryOptions &
  RuntimeConfigOptions & {
    classPrefix?: string
    pluginPolicy?: PluginPolicy
  }

/**
 * 装配编辑器运行时：创建独立的 Pinia 实例、编辑器 store、事件总线、错误运行时、
 * 元素 / 解析器注册表与浏览器输出能力，并组装为 {@link EditorContext}。
 * 领域插件（事件绑定与领域命令）安装完成后执行 `install` 回调；
 * 装配失败时释放已创建的资源并原样抛出错误。
 *
 * `installDesigner()` 与 `createEditorContext()` 均基于本函数封装。
 *
 * @param options - 运行时配置项，见 {@link EditorRuntimeOptions}。
 * @param install - 领域插件安装完成后的附加安装回调（如安装内置插件）。
 * @returns 新的编辑器上下文；调用方经 `context.dispose?.()` 释放资源。
 */
export function createEditorRuntime(
  options: EditorRuntimeOptions = {},
  install?: (ctx: EditorContext) => void,
): EditorContext {
  const previousPinia = hasInjectionContext() ? undefined : getActivePinia()
  const pinia = createPinia()
  const events = new TypedEventBus<DesignerEventMap>()
  const errors = options.errors ?? createErrorRuntime()
  const extensions = new ExtensionPointRegistry()
  const guides = new GuideRegistry()
  const preferences = new PreferenceStorageRegistry(
    options.persistPreferences
      ? (options.preferenceStorage ?? createLocalPreferenceStorage())
      : undefined,
  )
  let ctx: EditorContext | undefined
  let output: ReturnType<typeof createBrowserOutput> | undefined

  try {
    const registries = createRegistries({
      ...options,
      builtinElements,
    })
    const useStore = defineEditorStore({
      ...options,
      ...registries,
      errors,
      persistPreferences: true,
      preferenceStorage: preferences,
      storage: options.storage ?? false,
    })
    const store = useStore(pinia)
    bindEditorElements(store, registries.elements)
    bindEditorErrors(store, errors)
    bindStageService(store)
    store.config.configure(options)
    const browserOutput = createBrowserOutput(
      () => store.config.data.rendering.imageLoadTimeoutMs,
    )
    output = browserOutput
    let disposed = false
    const context: EditorContext = {
      classPrefix: resolveClassPrefix(options.classPrefix),
      commands: new CommandRegistry(() => context, events),
      dispose() {
        if (disposed) {
          return
        }
        disposeEditorView(context)
        context.plugins.close()
        browserOutput.dispose()
        events.offAll()
        disposePinia(pinia)
        disposed = true
      },
      elements: registries.elements,
      errors,
      events,
      extensions,
      getSelection() {
        return {
          bounds: store.selection.bounds,
          ids: [...store.selection.ids],
          nodes: store.selection.nodes,
          primary: store.selection.primary,
        }
      },
      guides,
      output: browserOutput,
      parsers: registries.parsers,
      plugins: new PluginManager(() => context, options.pluginPolicy),
      preferences,
      store() {
        if (disposed) {
          throw new Error('Designer has been disposed')
        }
        return store
      },
      templateLibrary: new TemplateLibraryRegistry(),
      get use() {
        return context.plugins.use.bind(context.plugins)
      },
      get zIndex() {
        return store.zIndex
      },
    }
    ctx = context
    const disposeBuiltinGuides = registerBuiltinGuideTargets(context)
    const dispose = context.dispose
    context.dispose = () => {
      disposeBuiltinGuides()
      dispose?.()
    }
    installDomainPlugins(context)
    install?.(context)
    return context
  } catch (error) {
    if (ctx) {
      ctx.dispose?.()
    } else {
      output?.dispose()
      events.offAll()
      disposePinia(pinia)
    }
    throw error
  } finally {
    setActivePinia(previousPinia)
  }
}
