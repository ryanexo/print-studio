import type { DesktopUpdateOffer } from '@printstack/bridge'
import type { HandlerContext } from '@printstack/protocol'

import { DESKTOP_UPDATE_PRODUCT } from '@printstack/bridge'
import { createHash, generateKeyPairSync, sign } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  createUpdateVerifier,
  openUpdateStaging,
} from '../main/infrastructure/update/staged-installer'
import { createDesktopUpdate } from '../main/services/desktop-update'

const installer = Buffer.from('fixture, not an executable')
const keys = generateKeyPairSync('ed25519')
const anotherKey = generateKeyPairSync('ed25519')
const publicKey = keys.publicKey
  .export({ format: 'der', type: 'spki' })
  .toString('base64')
const stagingDirectories: string[] = []

function offer(
  version = '1.2.4',
  privateKey = keys.privateKey,
): DesktopUpdateOffer {
  const manifest = JSON.stringify({
    arch: 'x64',
    platform: 'win32',
    product: DESKTOP_UPDATE_PRODUCT,
    schema: 1,
    sha512: createHash('sha512').update(installer).digest('hex'),
    size: installer.length,
    version,
  })
  return {
    manifest,
    signature: sign(null, Buffer.from(manifest), privateKey).toString('base64'),
  }
}

function context(
  id = 'session-1',
  signal = new AbortController().signal,
): HandlerContext {
  return {
    emit: vi.fn(),
    session: {
      id,
      origin: 'https://example.test',
      principal: { id: 'account' },
    },
    signal,
  }
}

async function fixture(beforeAppend?: () => Promise<void>) {
  const directory = await mkdtemp(join(tmpdir(), 'studio-update-test-'))
  stagingDirectories.push(directory)
  const filePath = join(directory, 'offline-update', 'PrintStudio-Update.exe')
  const stage = await openUpdateStaging(directory, vi.fn())
  const launch = vi.fn(async () => {})
  const callbacks: ((signal: AbortSignal) => Promise<void>)[] = []
  const requests = { busy: false }
  const log = vi.fn()
  const update = createDesktopUpdate({
    async createInstaller() {
      const staged = await stage()
      return {
        ...staged,
        async append(bytes, offset) {
          await beforeAppend?.()
          await staged.append(bytes, offset)
        },
        launch,
      }
    },
    currentVersion: '1.2.3',
    log,
    publish: vi.fn(),
    requestInstall(handoff) {
      if (requests.busy) {
        return 'busy'
      }
      callbacks.push(handoff)
      return 'started'
    },
    verifyOffer: createUpdateVerifier(publicKey),
  })
  const endpoint = update.bind()
  if (!endpoint) {
    throw new Error('Expected enabled endpoint')
  }
  return { callbacks, endpoint, filePath, launch, log, requests, update }
}

afterEach(async () => {
  vi.useRealTimers()
  await Promise.all(
    stagingDirectories
      .splice(0)
      .map((directory) => rm(directory, { force: true, recursive: true })),
  )
})

async function approve(
  f: Awaited<ReturnType<typeof fixture>>,
  ctx = context(),
) {
  const offered = f.endpoint.handlers['update.offer'](offer(), ctx)
  const state = f.update.state()
  if (state.phase !== 'offered') {
    throw new Error('Expected pending approval')
  }
  f.update.decide(state.id, true)
  const result = await offered
  if (result.status !== 'accepted') {
    throw new Error('Expected accepted transfer')
  }
  return result.transferId
}

async function finish(
  f: Awaited<ReturnType<typeof fixture>>,
  bytes = installer,
) {
  const transferId = await approve(f)
  const handlers = f.endpoint.handlers
  await handlers['update.append'](
    { bytes: bytes.toString('base64'), offset: 0, transferId },
    context(),
  )
  return handlers['update.finish']({ transferId }, context())
}

describe('desktop offline update', () => {
  it('checks signed releases without requesting approval or staging an installer', async () => {
    const f = await fixture()
    const check = f.endpoint.handlers['update.check']
    expect(check(offer('1.2.4'), context())).toEqual({
      available: true,
      version: '1.2.3',
    })
    expect(check(offer('1.2.3'), context())).toEqual({
      available: false,
      version: '1.2.3',
    })
    expect(() =>
      check(offer('1.2.4', anotherKey.privateKey), context()),
    ).toThrow(expect.objectContaining({ code: 'INVALID_PARAMS' }))
    expect(f.update.state()).toEqual({ phase: 'idle' })
    await f.update.close()
  })

  it('rejects an untrusted signer and ignores signed older or equal versions before local approval', async () => {
    const f = await fixture()
    await expect(
      f.endpoint.handlers['update.offer'](
        offer('1.2.4', anotherKey.privateKey),
        context(),
      ),
    ).rejects.toMatchObject({ code: 'INVALID_PARAMS' })
    await expect(
      f.endpoint.handlers['update.offer'](offer('1.2.3'), context()),
    ).resolves.toEqual({ status: 'current' })
    await expect(
      f.endpoint.handlers['update.offer'](offer('1.2.2'), context()),
    ).resolves.toEqual({ status: 'current' })
    expect(f.update.state()).toEqual({ phase: 'idle' })
    await f.update.close()
  })

  it('requires explicit approval and releases the pending prompt if the request is aborted', async () => {
    const f = await fixture()
    const controller = new AbortController()
    const pending = f.endpoint.handlers['update.offer'](
      offer(),
      context('session-1', controller.signal),
    )
    expect(f.update.state()).toMatchObject({ phase: 'offered' })
    await expect(
      f.endpoint.handlers['update.offer'](offer(), context('session-2')),
    ).rejects.toMatchObject({ code: 'SERVER_BUSY' })
    controller.abort()
    await expect(pending).resolves.toEqual({ status: 'declined' })
    expect(f.update.state()).toEqual({ phase: 'idle' })
    await f.update.close()
  })

  it('cannot append from another session or listener, out of order, or after disconnect', async () => {
    const f = await fixture()
    const transferId = await approve(f)
    const block = { bytes: installer.toString('base64'), offset: 0, transferId }
    await expect(
      f.endpoint.handlers['update.append'](block, context('session-2')),
    ).rejects.toMatchObject({ code: 'INVALID_PARAMS' })
    const newListener = f.update.bind()
    if (!newListener) {
      throw new Error('Expected new listener')
    }
    await expect(
      newListener.handlers['update.append'](block, context()),
    ).rejects.toMatchObject({ code: 'INVALID_PARAMS' })
    await expect(
      f.endpoint.handlers['update.append']({ ...block, offset: 1 }, context()),
    ).rejects.toMatchObject({ code: 'INVALID_PARAMS' })
    await f.endpoint.handlers['update.append'](block, context())
    f.endpoint.disconnect('session-1')
    await f.endpoint.close()
    await expect(readFile(f.filePath)).rejects.toMatchObject({ code: 'ENOENT' })
    await expect(
      f.endpoint.handlers['update.finish']({ transferId }, context()),
    ).rejects.toMatchObject({ code: 'INVALID_PARAMS' })
    expect(f.update.state()).toEqual({ phase: 'idle' })
    await f.update.close()
  })

  it('waits for a pending append before releasing the staging slot on disconnect', async () => {
    let resume!: () => void
    const barrier = new Promise<void>((resolve) => {
      resume = resolve
    })
    const f = await fixture(() => barrier)
    const transferId = await approve(f)
    const append = f.endpoint.handlers['update.append'](
      { bytes: installer.toString('base64'), offset: 0, transferId },
      context(),
    )
    const canceled = expect(append).rejects.toMatchObject({
      code: 'REQUEST_CANCELLED',
    })
    try {
      f.endpoint.disconnect('session-1')
      await expect(
        f.endpoint.handlers['update.offer'](offer(), context('session-2')),
      ).rejects.toMatchObject({ code: 'SERVER_BUSY' })
    } finally {
      resume()
      await canceled
      await f.endpoint.close()
      await f.update.close()
    }
    await expect(readFile(f.filePath)).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('rejects a modified installer and removes the staged file', async () => {
    const f = await fixture()
    await expect(
      finish(f, Buffer.alloc(installer.length, 42)),
    ).rejects.toMatchObject({ code: 'INVALID_PARAMS' })
    await expect(readFile(f.filePath)).rejects.toMatchObject({ code: 'ENOENT' })
    expect(f.update.state()).toEqual({ phase: 'idle' })
    expect(f.launch).not.toHaveBeenCalled()
    await f.update.close()
  })

  it('preserves verified readiness while prints are busy, and only launches after local confirmation and handoff', async () => {
    const f = await fixture()
    await finish(f)
    const state = f.update.state()
    if (state.phase !== 'ready') {
      throw new Error('Expected verified installer')
    }
    f.endpoint.disconnect('session-1')
    await f.endpoint.close()
    f.requests.busy = true
    expect(f.update.install(state.id)).toBe('busy')
    expect(f.update.state()).toEqual(state)
    expect(f.update.install('wrong')).toBe('unavailable')
    f.requests.busy = false
    expect(f.update.install(state.id)).toBe('started')
    expect(f.update.install(state.id)).toBe('unavailable')
    await f.update.close()
    expect(f.launch).not.toHaveBeenCalled()
    await f.callbacks[0](new AbortController().signal)
    expect(f.launch).toHaveBeenCalledOnce()
  })

  it('checks bytes again after shutdown and does not launch a file changed after verification', async () => {
    const f = await fixture()
    await finish(f)
    const state = f.update.state()
    if (state.phase !== 'ready') {
      throw new Error('Expected verified installer')
    }
    expect(f.update.install(state.id)).toBe('started')
    await f.update.close()
    await writeFile(f.filePath, Buffer.alloc(installer.length))
    await expect(f.callbacks[0](new AbortController().signal)).rejects.toThrow(
      '暂存安装包校验失败',
    )
    expect(f.launch).not.toHaveBeenCalled()
    await expect(readFile(f.filePath)).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('expires incomplete staging and allows a later upload', async () => {
    vi.useFakeTimers()
    const f = await fixture()
    await approve(f)
    await vi.advanceTimersByTimeAsync(30_000)
    await vi.waitFor(() => expect(f.update.state()).toEqual({ phase: 'idle' }))
    await f.endpoint.close()
    const endpoint = f.update.bind()
    if (!endpoint) {
      throw new Error('Expected new listener')
    }
    await approve({ ...f, endpoint })
    await f.update.close()
  })
})
