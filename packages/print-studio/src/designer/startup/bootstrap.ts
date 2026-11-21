import { nextTick } from 'vue'

import type { Designer } from '@/designer-types'

import type { EditorContext } from '../context/editor-context'
import type { DesignerViewOptions, StartupStage } from '../types'

import { createStartupLoading } from '../components/startup/startup-loading'
import { StartupLifecycle } from './lifecycle'
import { StartupPipeline } from './pipeline'

export interface StartupWorkspace {
  initialize(
    options: DesignerBootstrapOptions,
    signal: AbortSignal,
    lifecycle: StartupLifecycle,
  ): Promise<void>
  load(): Promise<void>
  show(visible: boolean): void
}

export interface DesignerBootstrapOptions extends DesignerViewOptions {
  setup?: (host: Pick<Designer, 'use'>) => Promise<void> | void
  standalone?: boolean
}

export function createDesignerBootstrap(
  ctx: EditorContext,
  parent: HTMLElement,
  options: DesignerBootstrapOptions,
) {
  const lifecycle = new StartupLifecycle()
  const abort = new AbortController()
  const loading =
    options.startup?.showLoading === false
      ? undefined
      : createStartupLoading(
          parent,
          options.standalone,
          options.startup?.onRetry ? retry : undefined,
        )

  async function retry(): Promise<void> {
    try {
      await options.startup?.onRetry?.()
    } catch (error) {
      await ctx.errors.capture(error, { source: 'designer.startup.retry' })
    }
  }

  async function showStage(stage: StartupStage): Promise<void> {
    options.startup?.onStageChange?.(stage)
    await loading?.showStage(stage)
  }

  async function run(
    loadView: () => Promise<StartupWorkspace> | StartupWorkspace,
  ): Promise<void> {
    let workspace: StartupWorkspace | undefined
    const pipeline = new StartupPipeline([
      {
        async run() {
          workspace = await loadView()
          abort.signal.throwIfAborted()
          await workspace.load()
        },
        stage: 'modules',
      },
      {
        run: () => workspace?.initialize(options, abort.signal, lifecycle),
        stage: 'designer',
      },
      { run: () => ctx.locale.initialize(abort.signal), stage: 'locale' },
      {
        async run() {
          workspace?.show(true)
          await nextTick()
        },
        stage: 'workspace',
      },
      { run: () => loading?.dismiss(), stage: 'ready' },
    ])
    try {
      await pipeline.run(showStage, abort.signal)
    } catch (error) {
      if (abort.signal.aborted) {
        throw error
      }
      abort.abort()
      workspace?.show(false)
      loading?.fail()
      try {
        lifecycle.rollback(error)
      } catch (failure) {
        await ctx.errors.capture(failure, { source: 'designer.startup' })
        throw failure
      }
    }
  }

  function dispose(): void {
    abort.abort()
    try {
      loading?.dispose()
    } finally {
      disposePlugins()
    }
  }

  function disposePlugins(): void {
    try {
      lifecycle.dispose()
    } catch (error) {
      void ctx.errors.capture(error, { source: 'designer.cleanup' })
    }
  }

  return { dispose, run, signal: abort.signal }
}
