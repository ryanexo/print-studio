import type { Event } from 'electron'

/** 生命周期协调依赖的 Electron 应用操作。 */
interface ApplicationHost {
  exit(code: number): void
  on(event: 'before-quit', listener: (event: Event) => void): void
  on(
    event: 'activate' | 'second-instance' | 'window-all-closed',
    listener: () => void,
  ): void
  quit(): void
  removeListener(event: 'before-quit', listener: (event: Event) => void): void
  removeListener(
    event: 'activate' | 'second-instance' | 'window-all-closed',
    listener: () => void,
  ): void
  whenReady(): Promise<void>
}

/** 应用生命周期使用的运行时和工作区操作。 */
interface ApplicationRuntime {
  close(): Promise<void>
  start(): Promise<void>
  workspace(): {
    focus(): void
    isAvailable(): boolean
    isCloseConfirmed(): boolean
    open(): Promise<void>
    requestClose(): void
  }
}

/** 协调 Electron 事件、工作区关闭确认和运行时退出。 */
export function createApplicationLifecycle(
  app: ApplicationHost,
  options: {
    quitTimeoutMs?: number
    reportShutdownError(error: unknown): void
    reportStartupError(error: unknown): void
  },
) {
  let state: 'exiting' | 'running' | 'starting' | 'stopping' = 'starting'
  let runtime: ApplicationRuntime | undefined

  /** 重新激活时创建缺失的工作区。 */
  function activate(): void {
    if (state === 'running' && runtime) {
      const workspace = runtime.workspace()
      if (!workspace.isAvailable()) {
        void workspace.open().catch((error: unknown) => {
          if (state === 'running') {
            options.reportStartupError(error)
          }
        })
      }
    }
  }

  /** 将第二实例的启动请求转交当前工作区。 */
  function focus(): void {
    if (state === 'running') {
      runtime?.workspace().focus()
    }
  }

  /** 保持所有窗口关闭后退出的行为。 */
  function allWindowsClosed(): void {
    if (state === 'running') {
      app.quit()
    }
  }

  /** 结束协调并解除 Electron 事件订阅。 */
  function finish(exitCode?: number): void {
    state = 'exiting'
    app.removeListener('activate', activate)
    app.removeListener('second-instance', focus)
    app.removeListener('window-all-closed', allWindowsClosed)
    app.removeListener('before-quit', beforeQuit)
    if (exitCode === undefined) {
      app.quit()
    } else {
      app.exit(exitCode)
    }
  }

  /** 等待运行时释放，达到退出上限时强制结束进程。 */
  async function stop(
    afterClose?: (signal: AbortSignal) => Promise<void>,
  ): Promise<void> {
    state = 'stopping'
    const controller = new AbortController()
    const timeout = setTimeout(() => {
      controller.abort()
      options.reportShutdownError(new Error('客户端退出清理超时'))
      finish(1)
    }, options.quitTimeoutMs ?? 15_000)
    try {
      await runtime?.close()
      if (state === 'stopping' && afterClose) {
        await afterClose(controller.signal)
      }
      if (state === 'stopping') {
        finish()
      }
    } catch (error) {
      if (state === 'stopping') {
        options.reportShutdownError(error)
        finish(1)
      }
    } finally {
      clearTimeout(timeout)
    }
  }

  /** 首次退出请求须经过工作区确认，清理期间拦截重复请求。 */
  function beforeQuit(event: Event): void {
    event.preventDefault()
    if (state === 'stopping' || state === 'exiting') {
      return
    }
    if (state === 'running' && runtime) {
      const workspace = runtime.workspace()
      if (workspace.isAvailable() && !workspace.isCloseConfirmed()) {
        workspace.requestClose()
        return
      }
    }
    void stop()
  }

  app.on('activate', activate)
  app.on('second-instance', focus)
  app.on('window-all-closed', allWindowsClosed)
  app.on('before-quit', beforeQuit)

  return {
    /** 本机确认后关闭运行时，再执行需要独占应用数据的操作。 */
    quitAfterRelease(afterClose: (signal: AbortSignal) => Promise<void>): void {
      if (state !== 'running') {
        throw new Error('客户端尚未就绪或已在退出')
      }
      void stop(afterClose)
    },
    /** Electron 就绪后启动运行时，并在启动失败回滚后报告错误。 */
    async start(createRuntime: () => ApplicationRuntime): Promise<void> {
      try {
        await app.whenReady()
        if (state !== 'starting') {
          return
        }
        runtime = createRuntime()
        await runtime.start()
        if (state === 'starting') {
          state = 'running'
        }
      } catch (error) {
        if (state === 'starting') {
          options.reportStartupError(error)
          finish()
        }
      }
    },
  }
}
