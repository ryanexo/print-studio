import { nextTick, watchEffect } from 'vue'

import type { Designer } from '../../designer-types'
import type { EditorContext } from '../context/editor-context'
import type { DesignerViewOptions, StartupStage } from '../types'

import logoUrl from '../../assets/logo.png?url'
import { trans } from '../../locales/runtime'
import { createStartupLoading } from '../components/startup/startup-loading'
import { waitForLoadingPaint } from '../components/startup/startup-loading-motion'
import { StartupLifecycle } from './lifecycle'
import { StartupPipeline } from './pipeline'

/** 设计器启动流水线驱动的工作区视图接口。 */
export interface StartupWorkspace {
  /** 初始化设计器实例与插件，并在取消信号触发或启动失败时通过生命周期回滚资源 */
  initialize(
    options: DesignerBootstrapOptions,
    signal: AbortSignal,
    lifecycle: StartupLifecycle,
  ): Promise<void>
  /** 预加载工作区所需的异步模块与资源 */
  load(): Promise<void>
  /** 控制工作区视图的显示或隐藏状态 */
  show(visible: boolean): void
}

/** 设计器启动引导配置选项。 */
export interface DesignerBootstrapOptions extends DesignerViewOptions {
  /** 启动期间的扩展安装钩子，可用于在初始化完成前注册插件 */
  setup?: (host: Pick<Designer, 'use'>) => Promise<void> | void
  /** 是否以独立模式运行设计器 */
  standalone?: boolean
}

export function createDesignerBootstrap(
  ctx: EditorContext,
  parent: HTMLElement,
  options: DesignerBootstrapOptions,
) {
  const lifecycle = new StartupLifecycle()
  const abort = new AbortController()
  const { startup } = options
  const loading = startup?.showLoading === false ? undefined : createLoading()
  const stopViewSync = loading ? watchEffect(loading.refresh) : undefined

  function createLoading() {
    return createStartupLoading(parent, {
      classPrefix: options.classPrefix ?? ctx.classPrefix,
      fullscreen: options.standalone,
      logoUrl,
      onRetry: startup?.onRetry,
      async onRetryError(error) {
        await ctx.errors.capture(error, { source: 'designer.startup.retry' })
      },
      translate(key) {
        return trans(
          key === 'reload' ? 'app.app.reloadButton' : `app.startup.${key}`,
        )
      },
    })
  }

  async function showStage(stage: StartupStage): Promise<void> {
    startup?.onStageChange?.(stage)
    if (loading) {
      loading.showStage(stage)
      await waitForLoadingPaint(abort.signal)
    }
  }

  function disposeLoading(): void {
    stopViewSync?.()
    loading?.dispose()
  }

  async function dismissLoading(): Promise<void> {
    await loading?.dismiss()
    disposeLoading()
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
      {
        async run() {
          workspace?.show(true)
          await nextTick()
        },
        stage: 'workspace',
      },
      { run: dismissLoading, stage: 'ready' },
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
      disposeLoading()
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
