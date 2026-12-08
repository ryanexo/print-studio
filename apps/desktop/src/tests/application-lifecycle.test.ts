import type { App } from 'electron'

import { EventEmitter } from 'node:events'
import { describe, expect, it, vi } from 'vitest'

import { createApplicationLifecycle } from '../main/application/lifecycle'

/** 由用例决定异步步骤何时结束。 */
function defer() {
  let resolve!: () => void
  let reject!: (error: Error) => void
  const promise = new Promise<void>((finish, fail) => {
    resolve = finish
    reject = fail
  })
  return { promise, reject, resolve }
}

/** 模拟 Electron 同步分发 before-quit 以及可取消的退出。 */
function createFixture() {
  const events = new EventEmitter()
  const quitProcess = vi.fn()
  const quit = () => {
    const preventDefault = vi.fn()
    events.emit('before-quit', { preventDefault })
    if (preventDefault.mock.calls.length === 0) {
      quitProcess()
    }
  }
  const app = {
    exit: vi.fn<App['exit']>(),
    on: events.on.bind(events),
    quit,
    removeListener: events.removeListener.bind(events),
    whenReady: vi.fn(() => Promise.resolve()),
  }
  const options = {
    reportShutdownError: vi.fn(),
    reportStartupError: vi.fn(),
  }
  const workspace = {
    focus: vi.fn(),
    isAvailable: vi.fn(() => true),
    isCloseConfirmed: vi.fn(() => false),
    open: vi.fn(() => Promise.resolve()),
    requestClose: vi.fn(),
  }
  const runtime = {
    close: vi.fn(() => Promise.resolve()),
    start: vi.fn(() => Promise.resolve()),
    workspace: () => workspace,
  }
  return { app, events, options, quitProcess, runtime, workspace }
}

describe('Electron application lifecycle', () => {
  it('runs reset only after resources close and exits after reset completes', async () => {
    const { app, options, quitProcess, runtime, workspace } = createFixture()
    const closing = defer()
    const clearing = defer()
    const clear = vi.fn(() => clearing.promise)
    runtime.close.mockReturnValue(closing.promise)
    const lifecycle = createApplicationLifecycle(app, options)
    await lifecycle.start(() => runtime)
    lifecycle.quitAfterRelease(clear)
    expect(workspace.requestClose).not.toHaveBeenCalled()
    expect(clear).not.toHaveBeenCalled()
    closing.resolve()
    await Promise.resolve()
    expect(clear).toHaveBeenCalledOnce()
    expect(quitProcess).not.toHaveBeenCalled()
    clearing.resolve()
    await Promise.resolve()
    expect(quitProcess).toHaveBeenCalledOnce()
  })

  it('never invokes a handoff when runtime cleanup fails', async () => {
    const { app, options, runtime } = createFixture()
    const installer = vi.fn(async () => {})
    const error = new Error('database fails to close')
    runtime.close.mockRejectedValue(error)
    const lifecycle = createApplicationLifecycle(app, options)
    await lifecycle.start(() => runtime)
    lifecycle.quitAfterRelease(installer)
    await Promise.resolve()
    expect(installer).not.toHaveBeenCalled()
    expect(options.reportShutdownError).toHaveBeenCalledExactlyOnceWith(error)
    expect(app.exit).toHaveBeenCalledExactlyOnceWith(1)
  })

  it('focuses on second instance, reopens on activation, and waits for close confirmation', async () => {
    const { app, events, options, quitProcess, runtime, workspace } =
      createFixture()
    const lifecycle = createApplicationLifecycle(app, options)
    await lifecycle.start(() => runtime)
    events.emit('second-instance')
    expect(workspace.focus).toHaveBeenCalledOnce()
    events.emit('activate')
    expect(workspace.open).not.toHaveBeenCalled()
    workspace.isAvailable.mockReturnValueOnce(false)
    events.emit('activate')
    expect(workspace.open).toHaveBeenCalledOnce()

    app.quit()
    expect(workspace.requestClose).toHaveBeenCalledOnce()
    expect(runtime.close).not.toHaveBeenCalled()
    workspace.isCloseConfirmed.mockReturnValue(true)
    app.quit()
    app.quit()
    expect(runtime.close).toHaveBeenCalledOnce()
    expect(quitProcess).not.toHaveBeenCalled()
    await Promise.resolve()
    expect(quitProcess).toHaveBeenCalledOnce()
    expect(events.eventNames()).toEqual([])
  })

  it('does not create a runtime if quitting before Electron is ready', async () => {
    const { app, options, quitProcess, runtime } = createFixture()
    const ready = defer()
    app.whenReady.mockReturnValue(ready.promise)
    const createRuntime = vi.fn(() => runtime)
    const lifecycle = createApplicationLifecycle(app, options)
    const startup = lifecycle.start(createRuntime)
    app.quit()
    ready.resolve()
    await startup
    expect(createRuntime).not.toHaveBeenCalled()
    expect(quitProcess).toHaveBeenCalledOnce()
  })

  it('closes a starting runtime and suppresses the expected startup cancellation', async () => {
    const { app, options, quitProcess, runtime } = createFixture()
    const pending = defer()
    runtime.start.mockReturnValue(pending.promise)
    runtime.close.mockImplementation(async () => {
      pending.reject(new Error('startup canceled'))
    })
    const lifecycle = createApplicationLifecycle(app, options)
    const startup = lifecycle.start(() => runtime)
    await Promise.resolve()
    app.quit()
    await startup
    expect(runtime.close).toHaveBeenCalledOnce()
    expect(options.reportStartupError).not.toHaveBeenCalled()
    expect(quitProcess).toHaveBeenCalledOnce()
  })

  it('reports a failed runtime startup after it rejects and detaches Electron events', async () => {
    const { app, events, options, quitProcess, runtime } = createFixture()
    const error = new Error('startup failed after rollback')
    runtime.start.mockRejectedValue(error)
    const lifecycle = createApplicationLifecycle(app, options)
    await lifecycle.start(() => runtime)
    expect(options.reportStartupError).toHaveBeenCalledExactlyOnceWith(error)
    expect(quitProcess).toHaveBeenCalledOnce()
    expect(events.eventNames()).toEqual([])
  })

  it('forces exit once when shutdown times out', async () => {
    vi.useFakeTimers()
    try {
      const { app, events, options, quitProcess, runtime, workspace } =
        createFixture()
      const pending = defer()
      runtime.close.mockReturnValue(pending.promise)
      workspace.isAvailable.mockReturnValue(false)
      const lifecycle = createApplicationLifecycle(app, {
        ...options,
        quitTimeoutMs: 10,
      })
      await lifecycle.start(() => runtime)
      events.emit('window-all-closed')
      await vi.advanceTimersByTimeAsync(10)
      expect(app.exit).toHaveBeenCalledExactlyOnceWith(1)
      expect(options.reportShutdownError).toHaveBeenCalledOnce()
      pending.resolve()
      await Promise.resolve()
      expect(quitProcess).not.toHaveBeenCalled()
      expect(events.eventNames()).toEqual([])
    } finally {
      vi.useRealTimers()
    }
  })
})
