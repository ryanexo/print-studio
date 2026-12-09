import { Client, createLoopbackPair, Server } from '@printstack/protocol'
import { describe, expect, it, vi } from 'vitest'

import type { DesktopUpdateOffer } from '../src/index'

import {
  createPrintClient,
  DESKTOP_UPDATE_PRODUCT,
  desktopUpdateContract,
  pairingContract,
  printClientContract,
  registerDesktopUpdate,
  UPDATE_CHUNK_BYTES,
} from '../src/index'

const id = 'a'.repeat(32)

function fixture(
  size: number,
  { register = true, withCheck = true, withPrint = true } = {},
) {
  const server = new Server({
    authenticate: (value) => {
      expect(value).toEqual({ token: 'token' })
      return { id: 'tester' }
    },
  })
  if (withPrint)
    server.registerExtension(printClientContract, {
      'print.jobs.cancel': () => {
        throw new Error('Not used')
      },
      'print.jobs.get': () => {
        throw new Error('Not used')
      },
      'print.jobs.list': () => [],
      'print.jobs.submit': () => {
        throw new Error('Not used')
      },
      'print.printers.list': () => [],
    })
  server.registerExtension(pairingContract, {
    'pairing.pair': () => ({ token: 'token' }),
  })
  const offer: DesktopUpdateOffer = {
    manifest: JSON.stringify({
      arch: 'x64',
      platform: 'win32',
      product: DESKTOP_UPDATE_PRODUCT,
      schema: 1,
      sha512: 'a'.repeat(128),
      size,
      version: '2.0.0',
    }),
    signature: Buffer.alloc(64).toString('base64'),
  }
  const received: Buffer[] = []
  const finish = vi.fn(() => ({}))
  const cancel = vi.fn(() => ({}))
  const propose = vi.fn(() => ({ status: 'accepted' as const, transferId: id }))
  const check = vi.fn((candidate, context) => {
    expect(candidate).toEqual(offer)
    expect(context.session.principal?.id).toBe('tester')
    return { available: true, version: '1.0.0' }
  })
  if (register)
    registerDesktopUpdate(server, {
      'update.append': ({ bytes, offset, transferId }, context) => {
        const block = Buffer.from(bytes, 'base64')
        expect(transferId).toBe(id)
        expect(context.session.principal?.id).toBe('tester')
        received.push(block)
        return { offset: offset + block.length }
      },
      'update.cancel': cancel,
      ...(withCheck ? { 'update.check': check } : {}),
      'update.finish': finish,
      'update.offer': propose,
    })
  const open = async () => {
    const pair = createLoopbackPair()
    server.acceptConnection(pair.server, { origin: 'https://example.test' })
    return pair.client
  }
  const client = createPrintClient({ open, storage: null })
  return {
    cancel,
    check,
    client,
    finish,
    offer,
    open,
    propose,
    received,
    server,
  }
}

describe('optional offline update extension', () => {
  it('authenticates and uploads on an update-only host without a print extension', async () => {
    const f = fixture(1, { withCheck: false, withPrint: false })
    try {
      expect(f.client.capabilities.updateUpload).toBe(false)
      await f.client.pair()
      expect(f.client.capabilities).toEqual({
        print: false,
        updateCheck: false,
        updateUpload: true,
      })
      await expect(
        f.client.updates.upload(f.offer, new Blob(['x'])),
      ).resolves.toEqual({ status: 'ready' })
      await expect(f.client.printers.list()).rejects.toMatchObject({
        code: 'METHOD_NOT_FOUND',
      })
      f.client.disconnect()
      expect(f.client.capabilities.updateUpload).toBe(false)
    } finally {
      f.client.dispose()
      f.server.close()
    }
  })

  it('checks an authenticated client version without making an update offer', async () => {
    const f = fixture(1)
    try {
      await f.client.pair()
      await expect(f.client.updates.check(f.offer)).resolves.toEqual({
        available: true,
        version: '1.0.0',
      })
      expect(f.check).toHaveBeenCalledOnce()
      expect(f.propose).not.toHaveBeenCalled()
      expect(f.received).toHaveLength(0)
    } finally {
      f.client.dispose()
      f.server.close()
    }
  })

  it('can still upload when the host does not implement version checks', async () => {
    const f = fixture(1, { withCheck: false })
    try {
      await f.client.pair()
      await expect(f.client.updates.check(f.offer)).rejects.toMatchObject({
        code: 'METHOD_NOT_FOUND',
      })
      await expect(
        f.client.updates.upload(f.offer, new Blob(['x'])),
      ).resolves.toEqual({
        status: 'ready',
      })
      expect(f.check).not.toHaveBeenCalled()
    } finally {
      f.client.dispose()
      f.server.close()
    }
  })

  it('uploads sequenced chunks over the paired session and reports verified readiness', async () => {
    const data = new Uint8Array(UPDATE_CHUNK_BYTES + 7).fill(173)
    const f = fixture(data.length)
    try {
      await f.client.pair()
      const onProgress = vi.fn()
      await expect(
        f.client.updates.upload(f.offer, new Blob([data]), { onProgress }),
      ).resolves.toEqual({ status: 'ready' })
      expect(f.received.map((block) => block.length)).toEqual([
        UPDATE_CHUNK_BYTES,
        7,
      ])
      expect(Buffer.concat(f.received)).toEqual(Buffer.from(data))
      expect(onProgress.mock.calls).toEqual([
        [UPDATE_CHUNK_BYTES, data.length],
        [data.length, data.length],
      ])
      expect(f.finish).toHaveBeenCalledOnce()
    } finally {
      f.client.dispose()
      f.server.close()
    }
  })

  it('does not upload on an unnegotiated endpoint or break printing', async () => {
    const f = fixture(1, { register: false })
    try {
      await f.client.pair()
      await expect(f.client.updates.check(f.offer)).rejects.toMatchObject({
        code: 'METHOD_NOT_FOUND',
      })
      await expect(
        f.client.updates.upload(f.offer, new Blob(['x'])),
      ).rejects.toMatchObject({ code: 'METHOD_NOT_FOUND' })
      await expect(f.client.printers.list()).resolves.toEqual([])
    } finally {
      f.client.dispose()
      f.server.close()
    }
  })

  it('rejects anonymous offers, invalid transfer IDs and oversized chunks with no handler effects', async () => {
    const f = fixture(1)
    const unauthenticated = new Client({
      extensions: [desktopUpdateContract],
      open: f.open,
    })
    try {
      await unauthenticated.connect()
      await expect(
        unauthenticated.request('update.offer', f.offer),
      ).rejects.toMatchObject({ code: 'AUTHENTICATION_REQUIRED' })
      await unauthenticated.authenticate({ token: 'token' })
      await expect(
        unauthenticated.request('update.finish', { transferId: '../app.exe' }),
      ).rejects.toMatchObject({ code: 'INVALID_PARAMS' })
      await expect(
        unauthenticated.request('update.append', {
          bytes: Buffer.alloc(UPDATE_CHUNK_BYTES + 1).toString('base64'),
          offset: 0,
          transferId: id,
        }),
      ).rejects.toMatchObject({ code: 'INVALID_PARAMS' })
      expect(f.finish).not.toHaveBeenCalled()
      expect(f.propose).not.toHaveBeenCalled()
      expect(f.received).toHaveLength(0)
    } finally {
      unauthenticated.close()
      f.client.dispose()
      f.server.close()
    }
  })

  it('does not connect or propose an already cancelled upload', async () => {
    const f = fixture(1)
    try {
      await expect(
        f.client.updates.upload(f.offer, new Blob(['x']), {
          signal: AbortSignal.abort(),
        }),
      ).rejects.toMatchObject({ code: 'REQUEST_CANCELLED' })
      expect(f.server.connectionCount).toBe(0)
      expect(f.propose).not.toHaveBeenCalled()
    } finally {
      f.client.dispose()
      f.server.close()
    }
  })

  it('cancels a partial upload without finishing it', async () => {
    const data = new Uint8Array(UPDATE_CHUNK_BYTES + 1)
    const f = fixture(data.length)
    const controller = new AbortController()
    try {
      await f.client.pair()
      await expect(
        f.client.updates.upload(f.offer, new Blob([data]), {
          onProgress: () => controller.abort(),
          signal: controller.signal,
        }),
      ).rejects.toMatchObject({ code: 'REQUEST_CANCELLED' })
      await vi.waitFor(() => expect(f.cancel).toHaveBeenCalledOnce())
      expect(f.received).toHaveLength(1)
      expect(f.finish).not.toHaveBeenCalled()
    } finally {
      f.client.dispose()
      f.server.close()
    }
  })
})
