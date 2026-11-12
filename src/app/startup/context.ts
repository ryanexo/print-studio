import type { App } from 'vue'

import type { ErrorRuntime } from '@/components/error-fallback/core'
import type { createStartupLoading } from '@/designer/components/startup/startup-loading'
import type { EditorContext } from '@/designer/context/editor-context'
import type { EditorRuntimeOptions } from '@/designer/context/editor-runtime'
import type { PluginInput } from '@/designer/plugins/types'

import { StartupLifecycle } from './lifecycle'

export interface PreparedApplication {
  designerOptions?: EditorRuntimeOptions
  dispose?: () => void
  plugins?: PluginInput[]
}

export interface AppBootstrapOptions {
  prepare?: (errors: ErrorRuntime) => Promise<PreparedApplication>
}

export interface AppHandle {
  dispose(): void
}

export interface ApplicationResources {
  app: App
  errors: ErrorRuntime
}

/** 启动阶段共享的运行时资源，不承载编辑器领域状态。 */
export class StartupContext {
  designerOptions: EditorRuntimeOptions = {}
  readonly lifecycle = new StartupLifecycle()

  loading?: ReturnType<typeof createStartupLoading>
  prepared: PreparedApplication = {}

  get application(): ApplicationResources {
    if (!this.#application) {
      throw new Error('Application resources have not been initialized')
    }

    return this.#application
  }

  set application(resources: ApplicationResources) {
    this.#application = resources
  }

  get designer(): EditorContext {
    if (!this.#designer) {
      throw new Error('Designer has not been initialized')
    }

    return this.#designer
  }

  set designer(designer: EditorContext) {
    this.#designer = designer
  }

  #application?: ApplicationResources

  #designer?: EditorContext

  constructor(readonly options: AppBootstrapOptions) {}
}
