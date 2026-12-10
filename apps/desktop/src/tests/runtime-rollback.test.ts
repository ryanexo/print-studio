import { EventEmitter } from 'node:events'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

import { createClientRuntime } from '../main/application/runtime'

const mocks = vi.hoisted(() => {
  return {
    blockChannel: '',
    channels: new Set<string>(),
    channelsAtRepositoryClose: [] as string[][],
    desktopDispose: vi.fn(),
    desktopOpen: vi.fn<(signal?: AbortSignal) => Promise<void>>(),
    repositoryClose: vi.fn(),
    settingsClose: vi.fn(),
    trustClose: vi.fn(),
  }
})

vi.mock('electron', () => {
  return {
    app: { isPackaged: false },
    BrowserWindow: class extends EventEmitter {
      webContents = new EventEmitter()
      private destroyed = false

      constructor() {
        super()
        Object.assign(this.webContents, {
          getPrintersAsync: async () => [
            {
              description: '',
              displayName: 'Office',
              isDefault: true,
              name: 'office',
            },
          ],
          setWindowOpenHandler() {},
        })
      }

      destroy() {
        this.destroyed = true
        this.emit('closed')
      }

      isDestroyed() {
        return this.destroyed
      }
    },
    ipcMain: {
      handle(channel: string) {
        if (channel === mocks.blockChannel) {
          throw new Error('IPC registration failed')
        }
        mocks.channels.add(channel)
      },
      on(channel: string) {
        mocks.channels.add(channel)
      },
      removeHandler(channel: string) {
        mocks.channels.delete(channel)
      },
      removeListener(channel: string) {
        mocks.channels.delete(channel)
      },
    },
    session: {
      fromPartition() {
        return {
          protocol: { handle() {}, unhandle() {} },
          webRequest: { onBeforeRequest() {} },
        }
      },
    },
  }
})

vi.mock('../main/interaction/desktop-window', () => {
  return {
    createDesktopWindow() {
      return {
        dialogs: { registerIpc() {} },
        dispose: mocks.desktopDispose,
        isAvailable: () => false,
        open: mocks.desktopOpen,
        publish() {},
        selectLogDirectory: async () => null,
        shellState() {},
      }
    },
  }
})

vi.mock(
  import('../main/infrastructure/storage/job-store'),
  async (importOriginal) => {
    const module = await importOriginal()
    return {
      openJobStore(path) {
        const repository = module.openJobStore(path)
        return {
          ...repository,
          close() {
            mocks.channelsAtRepositoryClose.push([...mocks.channels])
            repository.close()
            mocks.repositoryClose()
          },
        }
      },
    }
  },
)

vi.mock(
  import('../main/infrastructure/storage/settings'),
  async (importOriginal) => {
    const module = await importOriginal()
    return {
      openSettingsStore(path) {
        const store = module.openSettingsStore(path)
        return {
          ...store,
          close() {
            store.close()
            mocks.settingsClose()
          },
        }
      },
    }
  },
)

vi.mock(
  import('../main/infrastructure/storage/trust'),
  async (importOriginal) => {
    const module = await importOriginal()
    return {
      openTrustStore(path) {
        const store = module.openTrustStore(path)
        return {
          ...store,
          close() {
            store.close()
            mocks.trustClose()
          },
        }
      },
    }
  },
)

/** 在指定的本机端口创建临时监听器，验证运行时是否释放端口。 */
async function bindPort(port = 0) {
  const listener = createServer()
  await new Promise<void>((resolve, reject) => {
    listener.once('error', reject)
    listener.listen(port, '127.0.0.1', resolve)
  })
  const address = listener.address()
  if (!address || typeof address === 'string') {
    throw new Error('Expected a loopback port')
  }
  return {
    close: () =>
      new Promise<void>((resolve, reject) => {
        listener.close((error) => (error ? reject(error) : resolve()))
      }),
    port: address.port,
  }
}

describe('client runtime cleanup', () => {
  it('opens the workspace when the configured listener is occupied', async () => {
    vi.clearAllMocks()
    mocks.blockChannel = ''
    mocks.desktopOpen.mockResolvedValue(undefined)
    const userData = await mkdtemp(join(tmpdir(), 'client-runtime-'))
    const reservation = await bindPort()
    try {
      await writeFile(
        join(userData, 'connection.json'),
        JSON.stringify({
          certificatePath: '',
          host: '127.0.0.1',
          keyPath: '',
          port: reservation.port,
          tlsEnabled: false,
        }),
      )
      const runtime = createClientRuntime({
        requestQuit: vi.fn(),
        root: userData,
        storageDirectory: userData,
        userData,
        version: '0.1.0',
      })
      await runtime.start()
      expect(mocks.desktopOpen).toHaveBeenCalledOnce()
      expect(mocks.channels).toContain('server:info')
      await runtime.close()
      expect(mocks.channels.size).toBe(0)
    } finally {
      await reservation.close()
      await rm(userData, { force: true, recursive: true })
    }
  })

  it.each([
    'normal shutdown',
    'ipc',
    'workspace',
    'cancellation',
    'workspace failure during cancellation',
  ] as const)('releases runtime resources in order: %s', async (failure) => {
    vi.clearAllMocks()
    mocks.channelsAtRepositoryClose.length = 0
    mocks.desktopOpen.mockResolvedValue(undefined)
    mocks.blockChannel = failure === 'ipc' ? 'jobs:list' : ''
    if (failure === 'workspace') {
      mocks.desktopOpen.mockRejectedValue(new Error('Workspace load failed'))
    }
    const cancelStartup =
      failure === 'cancellation' ||
      failure === 'workspace failure during cancellation'
    if (cancelStartup) {
      mocks.desktopOpen.mockImplementation((signal) => {
        return new Promise<void>((_resolve, reject) => {
          signal?.addEventListener(
            'abort',
            () => {
              const error =
                failure === 'cancellation'
                  ? signal.reason
                  : new Error('Workspace load failed')
              reject(error)
            },
            { once: true },
          )
        })
      })
    }
    const userData = await mkdtemp(join(tmpdir(), 'client-runtime-'))
    const reservation = await bindPort()
    await reservation.close()
    try {
      await writeFile(
        join(userData, 'connection.json'),
        JSON.stringify({
          certificatePath: '',
          host: '127.0.0.1',
          keyPath: '',
          port: reservation.port,
          tlsEnabled: false,
        }),
      )
      const runtime = createClientRuntime({
        requestQuit: vi.fn(),
        root: userData,
        storageDirectory: userData,
        userData,
        version: '0.1.0',
      })
      if (failure === 'normal shutdown') {
        await runtime.start()
        expect(mocks.channels).toContain('preview:confirm')
        expect(mocks.channels).toContain('jobs:submit')
        await runtime.close()
      } else {
        const errors = {
          cancellation: 'Service startup was canceled',
          ipc: 'IPC registration failed',
          workspace: 'Workspace load failed',
          'workspace failure during cancellation': 'Workspace load failed',
        }
        const startup = runtime.start()
        const failed = expect(startup).rejects.toThrow(errors[failure])
        if (cancelStartup) {
          await vi.waitFor(() =>
            expect(mocks.desktopOpen).toHaveBeenCalledOnce(),
          )
          if (failure === 'cancellation') {
            await runtime.close()
          } else {
            await expect(runtime.close()).rejects.toThrow(errors[failure])
          }
        }
        await failed
      }
      expect(mocks.channelsAtRepositoryClose).toEqual([[]])
      expect(mocks.channels.size).toBe(0)
      expect(mocks.desktopDispose).toHaveBeenCalledOnce()
      expect(mocks.repositoryClose).toHaveBeenCalledOnce()
      expect(mocks.trustClose).toHaveBeenCalledOnce()
      expect(mocks.settingsClose).toHaveBeenCalledOnce()
      const released = await bindPort(reservation.port)
      await released.close()
    } finally {
      await rm(userData, { force: true, recursive: true })
    }
  })
})
