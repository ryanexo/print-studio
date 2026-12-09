import { createHash, sign } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { readFile, stat, writeFile } from 'node:fs/promises'
import { basename } from 'node:path'

import {
  encodeUpdatePublicKey,
  loadUpdateSigningKey,
} from './update-signing-key.mjs'

if (import.meta.main) {
  await runCli()
}

async function runCli() {
  const [installer, keyFile, publicKeyFile] = process.argv.slice(2)
  if (!installer) {
    throw new Error(
      'Usage: node apps/desktop/scripts/sign-update.mjs <installer.exe|--public-key> [private-key] [OpenSSH-public-key.pub]',
    )
  }
  const input = keyFile
    ? await readFile(keyFile)
    : process.env.PRINT_STUDIO_UPDATE_PRIVATE_KEY
  if (!input) {
    throw new Error(
      'Provide the Ed25519 private key via a file or PRINT_STUDIO_UPDATE_PRIVATE_KEY',
    )
  }
  const publicInput =
    publicKeyFile === undefined ? undefined : await readFile(publicKeyFile)
  const key = loadUpdateSigningKey(input, publicInput)
  const actual = encodeUpdatePublicKey(key)

  if (installer === '--public-key') {
    console.log(actual)
  } else {
    if (process.env.PRINT_STUDIO_UPDATE_PUBLIC_KEY !== actual) {
      throw new Error(
        'The signing key does not match PRINT_STUDIO_UPDATE_PUBLIC_KEY',
      )
    }
    await signInstaller(installer, key)
  }
}

/** Sign the current Windows x64 installer with an already loaded release key. */
export async function signInstaller(installer, key) {
  const {
    decodeDesktopUpdateManifest,
    DESKTOP_UPDATE_PRODUCT,
    MAX_UPDATE_BYTES,
  } = await import('@printstack/bridge')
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
    {
      flag: 'wx',
    },
  )
}
