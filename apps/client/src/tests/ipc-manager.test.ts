import type { BrowserWindow } from 'electron'

import { beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest'

import type { createPreloadIpc } from '../preload/ipc'
import type { PrintJob, PrintRequest } from '../shared/contracts'
import type { DesktopIpcEvents, DesktopIpcRequests } from '../shared/ipc'

import { createIpcManager } from '../main/interaction/ipc-manager'

declare const ipc: ReturnType<typeof createPreloadIpc>

const mocks = vi.hoisted(() => {
  return {
    handlers: new Map<string, (event: unknown, value: unknown) => unknown>(),
    listeners: new Map<string, (event: unknown, value: unknown) => void>(),
  }
})

vi.mock('electron', () => {
  return {
    ipcMain: {
      handle(
        channel: string,
        handler: (event: unknown, value: unknown) => unknown,
      ) {
        mocks.handlers.set(channel, handler)
      },
      on(channel: string, listener: (event: unknown, value: unknown) => void) {
        mocks.listeners.set(channel, listener)
      },
      removeHandler(channel: string) {
        mocks.handlers.delete(channel)
      },
      removeListener(channel: string) {
        mocks.listeners.delete(channel)
      },
    },
  }
})

describe('desktop IPC', () => {
  beforeEach(() => {
    mocks.handlers.clear()
    mocks.listeners.clear()
  })

  it('associates each request and event with its declared payload', () => {
    expectTypeOf<
      DesktopIpcRequests['jobs:submit']['input']
    >().toEqualTypeOf<PrintRequest>()
    expectTypeOf<
      DesktopIpcRequests['jobs:submit']['output']
    >().toEqualTypeOf<PrintJob>()
    expectTypeOf<
      DesktopIpcRequests['window:get-all']['output']
    >().toEqualTypeOf<DesktopIpcRequests['window:open']['output'][]>()
    expectTypeOf<DesktopIpcEvents['window:state']>().toEqualTypeOf<boolean>()
  })

  it('types the payloads accepted by the preload request and subscription', () => {
    expectTypeOf<typeof ipc.invoke<'jobs:remove'>>()
      .parameter(1)
      .toEqualTypeOf<string>()
    expectTypeOf<typeof ipc.subscribe<'window:state'>>()
      .parameter(1)
      .toEqualTypeOf<(value: boolean) => void>()
  })

  it('accepts only the registered window, its main frame, and its exact URL', () => {
    const frame = { url: 'file:///app/index.html' }
    const sender = { mainFrame: frame }
    const window = {
      isDestroyed: () => false,
      webContents: sender,
    } as unknown as BrowserWindow
    const manager = createIpcManager()
    const handler = vi.fn(() => [])
    manager
      .scope(() => {
        return { url: frame.url, window }
      })
      .handle('jobs:list', handler)
    const invoke = mocks.handlers.get('jobs:list')
    if (!invoke) {
      throw new Error('IPC handler was not registered')
    }

    expect(invoke({ sender, senderFrame: frame }, undefined)).toEqual([])
    expect(() => invoke({ sender: {}, senderFrame: frame }, undefined)).toThrow(
      'Unauthorized desktop request',
    )
    expect(() =>
      invoke({ sender, senderFrame: { url: frame.url } }, undefined),
    ).toThrow('Unauthorized desktop request')
    expect(() =>
      invoke(
        { sender, senderFrame: { ...frame, url: 'file:///other.html' } },
        undefined,
      ),
    ).toThrow('Unauthorized desktop request')
    expect(handler).toHaveBeenCalledOnce()

    manager.dispose()
    expect(mocks.handlers.has('jobs:list')).toBe(false)
  })

  it('ignores untrusted one-way messages and removes their listeners', () => {
    const frame = { url: 'file:///app/dialog.html' }
    const sender = { mainFrame: frame }
    const window = {
      isDestroyed: () => false,
      webContents: sender,
    } as unknown as BrowserWindow
    const manager = createIpcManager()
    const listener = vi.fn()
    manager
      .scope(() => {
        return { url: frame.url, window }
      })
      .on('dialog:theme', listener)
    const send = mocks.listeners.get('dialog:theme')
    if (!send) {
      throw new Error('IPC listener was not registered')
    }

    send({ sender, senderFrame: { ...frame } }, 'dark')
    expect(listener).not.toHaveBeenCalled()
    send({ sender, senderFrame: frame }, 'dark')
    expect(listener).toHaveBeenCalledExactlyOnceWith('dark')

    manager.dispose()
    expect(mocks.listeners.has('dialog:theme')).toBe(false)
  })
})
