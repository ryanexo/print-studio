import {
  decodeDesktopUpdateManifest,
  DESKTOP_UPDATE_PRODUCT,
  MAX_UPDATE_BYTES,
} from '@printstack/bridge'
import {
  createHash,
  createPrivateKey,
  createPublicKey,
  sign,
} from 'node:crypto'
import { createReadStream } from 'node:fs'
import { readFile, stat, writeFile } from 'node:fs/promises'
import { basename } from 'node:path'

const [installer, keyFile] = process.argv.slice(2)
if (!installer)
  throw new Error(
    'Usage: node scripts/sign-update.mjs <installer.exe> [private-key.pem]',
  )
const pem = keyFile
  ? await readFile(keyFile)
  : process.env.PRINT_STUDIO_UPDATE_PRIVATE_KEY
if (!pem)
  throw new Error(
    'Provide the Ed25519 private key via a PEM file or PRINT_STUDIO_UPDATE_PRIVATE_KEY',
  )
const key = createPrivateKey(pem)
if (key.asymmetricKeyType !== 'ed25519')
  throw new Error('The signing key must be Ed25519')
const pinned = process.env.PRINT_STUDIO_UPDATE_PUBLIC_KEY
const actual = createPublicKey(key)
  .export({ format: 'der', type: 'spki' })
  .toString('base64')
if (!pinned || pinned !== actual)
  throw new Error(
    'The signing key does not match PRINT_STUDIO_UPDATE_PUBLIC_KEY',
  )

const { version } = JSON.parse(
  await readFile(new URL('../package.json', import.meta.url), 'utf8'),
)
const { size } = await stat(installer)
if (
  basename(installer) !== `Print Studio Desktop v${version}.exe` ||
  size < 1 ||
  size > MAX_UPDATE_BYTES
) {
  throw new Error(
    'Use the full Windows x64 NSIS installer from the current Desktop build',
  )
}
const hash = createHash('sha512')
let read = 0
for await (const chunk of createReadStream(installer)) {
  read += chunk.length
  if (read > size) throw new Error('The installer changed while being signed')
  hash.update(chunk)
}
if (read !== size) throw new Error('The installer changed while being signed')
const manifest = JSON.stringify({
  arch: 'x64',
  platform: 'win32',
  product: DESKTOP_UPDATE_PRODUCT,
  schema: 1,
  sha512: hash.digest('hex'),
  size,
  version,
})
decodeDesktopUpdateManifest(manifest)
const signature = sign(null, Buffer.from(manifest, 'utf8'), key).toString(
  'base64',
)
await writeFile(
  installer + '.update.json',
  JSON.stringify({ manifest, signature }) + '\n',
  { flag: 'wx' },
)
