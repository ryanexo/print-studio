import { X509Certificate } from 'node:crypto'
import { mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { connect, createServer } from 'node:tls'
import { expect, test } from 'vitest'

import { generateTlsCertificate } from '../main/infrastructure/transport/tls-certificate'

test('generates a trusted server chain with address SANs and no root private key on disk', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'print-studio-tls-'))
  try {
    const files = await generateTlsCertificate(directory, '192.0.2.48')
    const cert = await readFile(files.certificatePath)
    const key = await readFile(files.keyPath)
    const root = new X509Certificate(await readFile(files.rootCertificatePath))
    const leaf = new X509Certificate(cert)
    expect(root.ca).toBe(true)
    expect(leaf.ca).toBe(false)
    expect(leaf.verify(root.publicKey)).toBe(true)
    expect(leaf.checkHost('localhost')).toBe('localhost')
    expect(leaf.checkIP('127.0.0.1')).toBe('127.0.0.1')
    expect(leaf.checkIP('::1')).toBe('::1')
    expect(leaf.checkIP('192.0.2.48')).toBe('192.0.2.48')
    expect(leaf.checkHost('unrelated.example')).toBeUndefined()
    if (process.platform !== 'win32') {
      const { mode } = await stat(files.keyPath)
      expect(mode & 0o777).toBe(0o600)
    }

    const server = createServer({ cert, key })
    try {
      await new Promise<void>((resolve, reject) => {
        server.once('error', reject).listen(0, '127.0.0.1', resolve)
      })
      const address = server.address()
      if (!address || typeof address === 'string') {
        throw new Error('TLS test server did not bind to TCP')
      }
      await new Promise<void>((resolve, reject) => {
        const socket = connect({
          ca: root.toString(),
          host: '127.0.0.1',
          port: address.port,
        })
        socket.once('error', reject)
        socket.once('secureConnect', () => {
          socket.destroy()
          resolve()
        })
      })
    } finally {
      await new Promise<void>((resolve) => {
        server.close(() => resolve())
      })
    }
    const output = await readdir(dirname(files.keyPath))
    expect(output.sort()).toEqual([
      'print-studio-root.crt',
      'server-key.pem',
      'server.pem',
    ])
    await files.discard()
    expect(await readdir(directory)).toEqual([])
  } finally {
    await rm(directory, { force: true, recursive: true })
  }
})
