import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { generateKeyPairSync } from 'node:crypto'
import { mkdtemp, rmdir, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const buildScript = fileURLToPath(
  new URL('./build-desktop.mjs', import.meta.url),
)
const root = fileURLToPath(new URL('../../../', import.meta.url))
const { privateKey, publicKey } = generateKeyPairSync('ed25519')
const publicKeyBase64 = publicKey
  .export({ format: 'der', type: 'spki' })
  .toString('base64')
const publicKeyPem = publicKey.export({ format: 'pem', type: 'spki' })

function openSshPublicKey() {
  const { x } = publicKey.export({ format: 'jwk' })
  const prefix = Buffer.from('0000000b7373682d6564323535313900000020', 'hex')
  const data = Buffer.concat([prefix, Buffer.from(x, 'base64url')])
  return `ssh-ed25519 ${data.toString('base64')} test fixture`
}

async function setup(t) {
  const directory = await mkdtemp(join(tmpdir(), 'print-studio-desktop-build-'))
  const cli = join(directory, 'pnpm.mjs')
  const keyPath = join(directory, 'release key.pub')
  t.after(async () => {
    await unlink(keyPath)
    await unlink(cli)
    await rmdir(directory)
  })
  await writeFile(keyPath, openSshPublicKey())
  await writeFile(
    cli,
    `
    if (process.env.PRINT_STUDIO_UPDATE_PRIVATE_KEY) process.exit(2)
    console.log(JSON.stringify([process.argv.slice(2), process.env.PRINT_STUDIO_UPDATE_PUBLIC_KEY]))
  `,
  )

  return {
    build(args, inheritedKey = '') {
      return spawnSync(process.execPath, [buildScript, ...args], {
        cwd: root,
        encoding: 'utf8',
        env: {
          ...process.env,
          npm_execpath: cli,
          PRINT_STUDIO_UPDATE_PRIVATE_KEY: 'not-for-the-build',
          PRINT_STUDIO_UPDATE_PUBLIC_KEY: inheritedKey,
        },
      })
    },
    keyPath,
  }
}

function expectBuildKey(result, key) {
  assert.equal(result.status, 0, result.stderr)
  assert.deepEqual(
    result.stdout
      .trim()
      .split(/\r?\n/)
      .map((line) => JSON.parse(line)),
    [
      [['bridge:build'], key],
      [['--filter', '@printstack/desktop', 'build'], key],
    ],
  )
}

test('passes a public file or inline public key to the Desktop build', async (t) => {
  const { build, keyPath } = await setup(t)
  expectBuildKey(build(['--public-key', keyPath], 'ignored'), publicKeyBase64)
  for (const value of [publicKeyBase64, publicKeyPem, openSshPublicKey()]) {
    expectBuildKey(build([`--public-key=${value}`], 'ignored'), publicKeyBase64)
  }
})

test('allows no key, honors the environment, and clears it on explicit empty input', async (t) => {
  const { build } = await setup(t)
  expectBuildKey(build([]), '')
  expectBuildKey(build([], publicKeyBase64), publicKeyBase64)
  expectBuildKey(build(['--public-key='], publicKeyBase64), '')
})

test('rejects a private key or a missing public key file before any build step', async (t) => {
  const { build, keyPath } = await setup(t)
  for (const value of [
    privateKey.export({ format: 'pem', type: 'pkcs8' }),
    `${keyPath}.missing`,
  ]) {
    const result = build([`--public-key=${value}`])
    assert.notEqual(result.status, 0)
    assert.equal(result.stdout, '')
  }
})
