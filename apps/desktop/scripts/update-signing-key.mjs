import { createPrivateKey, createPublicKey } from 'node:crypto'

const keyType = 'ssh-ed25519'
const keyMagic = Buffer.from('openssh-key-v1\0')
// PKCS#8 PrivateKeyInfo for Ed25519 with a 32-byte RFC 8410 seed.
const ed25519Prefix = Buffer.from('302e020100300506032b657004220420', 'hex')

function readSshFields(bytes) {
  let offset = 0
  function uint32() {
    if (offset + 4 > bytes.length) throw new Error('Truncated OpenSSH key')
    const value = bytes.readUInt32BE(offset)
    offset += 4
    return value
  }
  return {
    bytes() {
      const size = uint32()
      const end = offset + size
      if (end > bytes.length) throw new Error('Truncated OpenSSH key')
      const value = bytes.subarray(offset, end)
      offset = end
      return value
    },
    rest() {
      return bytes.subarray(offset)
    },
    uint32,
  }
}

function decodeSshPublicKey(blob) {
  const fields = readSshFields(blob)
  const type = fields.bytes().toString('ascii')
  const publicBytes = fields.bytes()
  if (type !== keyType || publicBytes.length !== 32 || fields.rest().length) {
    throw new Error('Expected an OpenSSH Ed25519 public key')
  }
  return publicBytes
}

function importOpenSshKey(body) {
  const bytes = Buffer.from(body, 'base64')
  if (!bytes.subarray(0, keyMagic.length).equals(keyMagic)) {
    throw new Error('Invalid OpenSSH key header')
  }

  const fields = readSshFields(bytes.subarray(keyMagic.length))
  const cipher = fields.bytes().toString('ascii')
  const kdf = fields.bytes().toString('ascii')
  const kdfOptions = fields.bytes()
  if (cipher !== 'none' || kdf !== 'none' || kdfOptions.length) {
    throw new Error('Encrypted OpenSSH keys are not supported by this script')
  }
  if (fields.uint32() !== 1) throw new Error('Expected one OpenSSH key')
  const publicBytes = decodeSshPublicKey(fields.bytes())
  const privateFields = readSshFields(fields.bytes())
  if (
    fields.rest().length ||
    privateFields.uint32() !== privateFields.uint32()
  ) {
    throw new Error('Invalid OpenSSH key container')
  }
  const type = privateFields.bytes().toString('ascii')
  const innerPublic = privateFields.bytes()
  const secret = privateFields.bytes()
  privateFields.bytes() // Comment
  const padding = privateFields.rest()
  if (
    type !== keyType ||
    !innerPublic.equals(publicBytes) ||
    secret.length !== 64 ||
    !secret.subarray(32).equals(publicBytes) ||
    padding.length > 8 ||
    padding.some((byte, index) => byte !== index + 1)
  ) {
    throw new Error('Invalid OpenSSH Ed25519 private key')
  }
  const key = createPrivateKey({
    format: 'der',
    key: Buffer.concat([ed25519Prefix, secret.subarray(0, 32)]),
    type: 'pkcs8',
  })
  if (!exportSshPublicBytes(key).equals(publicBytes)) {
    throw new Error('OpenSSH private key does not match its public key')
  }
  return key
}

function exportSshPublicBytes(key) {
  const { x } = createPublicKey(key).export({ format: 'jwk' })
  return Buffer.from(x, 'base64url')
}

/** Import a release key in memory and reject a mismatched OpenSSH .pub file. */
export function loadUpdateSigningKey(input, publicInput) {
  const text = input.toString().trim()
  const match =
    /^-----BEGIN OPENSSH PRIVATE KEY-----\s+([A-Za-z0-9+/=\r\n]+)\s+-----END OPENSSH PRIVATE KEY-----$/.exec(
      text,
    )
  const key = match ? importOpenSshKey(match[1]) : createPrivateKey(text)
  if (key.asymmetricKeyType !== 'ed25519') {
    throw new Error('The signing key must be Ed25519')
  }
  if (publicInput !== undefined) {
    const [type, body] = publicInput.toString().trim().split(/\s+/)
    if (type !== keyType || !body) {
      throw new Error('Expected an OpenSSH Ed25519 public key')
    }
    const publicBytes = decodeSshPublicKey(Buffer.from(body, 'base64'))
    if (!exportSshPublicBytes(key).equals(publicBytes)) {
      throw new Error('The OpenSSH public and private keys do not match')
    }
  }
  return key
}

/** Import an Ed25519 public key from OpenSSH, SPKI PEM, or SPKI Base64 text. */
export function loadUpdatePublicKey(input) {
  const text = input.trim()
  let key
  if (text.startsWith(`${keyType} `) || text.startsWith(`${keyType}\t`)) {
    const [, body] = text.split(/\s+/)
    const bytes = decodeSshPublicKey(Buffer.from(body, 'base64'))
    key = createPublicKey({
      format: 'jwk',
      key: { crv: 'Ed25519', kty: 'OKP', x: bytes.toString('base64url') },
    })
  } else if (
    /^-----BEGIN PUBLIC KEY-----\s+[A-Za-z0-9+/=\r\n]+\s+-----END PUBLIC KEY-----$/.test(
      text,
    )
  ) {
    key = createPublicKey(text)
  } else if (/^[A-Za-z0-9+/]{59}=$/.test(text)) {
    key = createPublicKey({
      format: 'der',
      key: Buffer.from(text, 'base64'),
      type: 'spki',
    })
  }

  if (key?.asymmetricKeyType !== 'ed25519') {
    throw new Error(
      'Expected an Ed25519 public key in OpenSSH, SPKI PEM, or SPKI Base64 format',
    )
  }
  return key
}

/** Encode the deployment trust root consumed by PRINT_STUDIO_UPDATE_PUBLIC_KEY. */
export function encodeUpdatePublicKey(key) {
  const publicKey = key.type === 'public' ? key : createPublicKey(key)
  return publicKey.export({ format: 'der', type: 'spki' }).toString('base64')
}
