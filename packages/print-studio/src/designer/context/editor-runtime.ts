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
import type { DesignerOptions } from '@/designer-types'
import type { PluginPolicy } from '@/designer/plugins/plugin-manager'
import type { DocumentStoreOptions } from '@/designer/stores/document-store'
import type { RegistryOptions } from '@/runtime/registries'

import { createErrorRuntime } from '@/components/error-fallback/core'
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
import { createDesignerLocale } from '@/locales/designer-locale'
import { createBrowserOutput } from '@/runtime/browser-output'
import { createRegistries } from '@/runtime/registries'

import type { EditorContext } from './editor-context'

import { disposeEditorView } from './editor-view'

export const EditorContextKey: InjectionKey<EditorContext> =
  Symbol('editor-context')

export type EditorRuntimeOptions = Omit<
  DocumentStoreOptions,
  'elements' | 'parsers'
> &
  Pick<DesignerOptions, 'locale' | 'localeMessages'> &
  RegistryOptions &
  RuntimeConfigOptions & {
    pluginPolicy?: PluginPolicy
  }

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
  let releaseResourceLocales: (() => void) | undefined

  try {
    const registries = createRegistries({
      ...options,
      builtinElements,
    })
    releaseResourceLocales = registries.releaseResourceLocales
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
      commands: new CommandRegistry(() => context, events),
      dispose() {
        if (disposed) {
          return
        }
        disposeEditorView(context)
        context.plugins.close()
        context.locale.dispose()
        releaseResourceLocales?.()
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
      locale: createDesignerLocale(preferences, errors, options),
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
      releaseResourceLocales?.()
      output?.dispose()
      events.offAll()
      disposePinia(pinia)
    }
    throw error
  } finally {
    setActivePinia(previousPinia)
  }
}
