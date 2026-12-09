import assert from 'node:assert/strict'
import { generateKeyPairSync, sign, verify } from 'node:crypto'
import { test } from 'node:test'

import {
  encodeUpdatePublicKey,
  loadUpdateSigningKey,
} from './update-signing-key.mjs'

function uint32(value) {
  const bytes = Buffer.alloc(4)
  bytes.writeUInt32BE(value)
  return bytes
}

function field(value) {
  const bytes = Buffer.from(value)
  return Buffer.concat([uint32(bytes.length), bytes])
}

function openSshFixture({ encrypted = false } = {}) {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519')
  const { d, x } = privateKey.export({ format: 'jwk' })
  const publicBytes = Buffer.from(x, 'base64url')
  const publicBlob = Buffer.concat([field('ssh-ed25519'), field(publicBytes)])
  const privateBlob = Buffer.concat([
    uint32(29),
    uint32(29),
    field('ssh-ed25519'),
    field(publicBytes),
    field(Buffer.concat([Buffer.from(d, 'base64url'), publicBytes])),
    field('test fixture'),
  ])
  const padding = Buffer.from(
    Array.from(
      { length: (8 - (privateBlob.length % 8)) % 8 },
      (_, index) => index + 1,
    ),
  )
  const body = Buffer.concat([
    Buffer.from('openssh-key-v1\0'),
    field(encrypted ? 'aes256-ctr' : 'none'),
    field(encrypted ? 'bcrypt' : 'none'),
    field(''),
    uint32(1),
    field(publicBlob),
    field(Buffer.concat([privateBlob, padding])),
  ]).toString('base64')
  return {
    pem: `-----BEGIN OPENSSH PRIVATE KEY-----\n${body}\n-----END OPENSSH PRIVATE KEY-----`,
    pub: `ssh-ed25519 ${publicBlob.toString('base64')} test fixture`,
    publicKey,
  }
}

test('imports an OpenSSH Ed25519 pair without changing the signed bytes', () => {
  const { pem, pub, publicKey } = openSshFixture()
  const key = loadUpdateSigningKey(pem, pub)
  const message = Buffer.from('update manifest fixture')
  assert.equal(
    encodeUpdatePublicKey(key),
    publicKey.export({ format: 'der', type: 'spki' }).toString('base64'),
  )
  assert.ok(verify(null, message, publicKey, sign(null, message, key)))
})

test('rejects mismatched public keys and encrypted OpenSSH containers', () => {
  const first = openSshFixture()
  const second = openSshFixture()
  assert.throws(
    () => loadUpdateSigningKey(first.pem, second.pub),
    /do not match/,
  )
  assert.throws(
    () => loadUpdateSigningKey(openSshFixture({ encrypted: true }).pem),
    /Encrypted OpenSSH keys/,
  )
})

test('keeps support for a PKCS#8 Ed25519 PEM', () => {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519')
  const imported = loadUpdateSigningKey(
    privateKey.export({ format: 'pem', type: 'pkcs8' }),
  )
  assert.equal(
    encodeUpdatePublicKey(imported),
    publicKey.export({ format: 'der', type: 'spki' }).toString('base64'),
  )
})
