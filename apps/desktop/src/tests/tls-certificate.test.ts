import { X509Certificate } from 'node:crypto'
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
  stat,
  symlink,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { connect, createServer } from 'node:tls'
import { expect, test } from 'vitest'

import { DEFAULT_CONNECTION_CONFIG } from '../main/core/config'
import {
  createGeneratedTlsStorage,
  generateTlsCertificate,
} from '../main/infrastructure/transport/tls-certificate'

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

test('finds historical and incomplete bundles without deleting extra files or following directory links', async () => {
  const workspace = await mkdtemp(join(tmpdir(), 'print-studio-tls-'))
  const directory = join(workspace, 'managed')
  const active = join(directory, 'generated-active')
  const stale = join(directory, 'generated-Legacy')
  const external = join(workspace, 'external')
  const storage = createGeneratedTlsStorage(directory)
  try {
    await expect(storage.inspect(DEFAULT_CONNECTION_CONFIG)).resolves.toEqual({
      discard: [],
      inUse: false,
    })
    await Promise.all(
      [active, stale, external].map((path) => mkdir(path, { recursive: true })),
    )
    const certificatePath = join(active, 'server.pem')
    const keyPath = join(active, 'server-key.pem')
    const rootCertificatePath = join(active, 'print-studio-root.crt')
    const externalCertificate = join(external, 'server.pem')
    const userFile = join(stale, 'custom.crt')
    const staleKey = join(stale, 'server-key.pem')
    await Promise.all(
      [certificatePath, keyPath, staleKey, userFile, externalCertificate].map(
        (file) => writeFile(file, 'fixture'),
      ),
    )
    await symlink(external, join(directory, 'generated-Linked'), 'junction')
    const alias = join(workspace, 'alias')
    await symlink(active, alias, 'junction')
    const config = {
      ...DEFAULT_CONNECTION_CONFIG,
      certificatePath: join(alias, 'server.pem'),
      keyPath,
    }
    const guideDirectory = await realpath(active)
    const missingRoot = await storage.inspect(config)
    expect(missingRoot).toMatchObject({
      guide: { directory: guideDirectory },
      inUse: true,
    })
    expect(missingRoot.guide).not.toHaveProperty('certificatePath')
    await writeFile(rootCertificatePath, 'fixture')
    const found = await storage.inspect(config)
    expect(found.guide).toEqual({
      certificatePath: join(guideDirectory, 'print-studio-root.crt'),
      directory: guideDirectory,
    })
    expect(found.discard).toHaveLength(2)
    await Promise.all(found.discard.map((discard) => discard()))
    expect(await readdir(stale)).toEqual(['custom.crt'])
    expect(await readFile(externalCertificate, 'utf8')).toBe('fixture')
    await expect(storage.inspect(DEFAULT_CONNECTION_CONFIG)).resolves.toEqual({
      discard: [],
      inUse: false,
    })
  } finally {
    await rm(workspace, { force: true, recursive: true })
  }
})
