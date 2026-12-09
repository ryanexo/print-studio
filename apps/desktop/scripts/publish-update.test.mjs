import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash, generateKeyPairSync, sign, verify } from 'node:crypto'
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rmdir,
  unlink,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(new URL('./publish-update.mjs', import.meta.url))
const { version } = JSON.parse(
  await readFile(new URL('../package.json', import.meta.url), 'utf8'),
)
const name = `Print Studio Desktop v${version}.exe`

test('builds with the derived public key and publishes a signed upgrade without overwriting', async (t) => {
  const tempRoot = await realpath(tmpdir())
  const work = await mkdtemp(join(tempRoot, 'print-studio-update-test-'))
  const keyPath = join(work, 'release-key.pem')
  const pnpm = join(work, 'pnpm.mjs')
  const destination = join(work, 'public desktop')
  const entryPath = join(destination, 'update.json')
  const { privateKey, publicKey } = generateKeyPairSync('ed25519')
  await mkdir(destination)
  t.after(async () => {
    for (const file of await readdir(destination)) {
      await unlink(join(destination, file))
    }
    await rmdir(destination)
    await unlink(pnpm)
    await unlink(keyPath)
    await rmdir(work)
  })
  await writeFile(keyPath, privateKey.export({ format: 'pem', type: 'pkcs8' }))
  await writeFile(
    pnpm,
    `
    import assert from 'node:assert/strict'
    import { writeFile } from 'node:fs/promises'
    import { join } from 'node:path'
    const expectedKey = ${JSON.stringify(publicKey.export({ format: 'der', type: 'spki' }).toString('base64'))}
    assert.equal(process.env.PRINT_STUDIO_UPDATE_PUBLIC_KEY, expectedKey)
    assert.equal(process.env.PRINT_STUDIO_UPDATE_PRIVATE_KEY, undefined)
    const args = process.argv.slice(2)
    if (args.includes('electron-builder')) {
      assert.deepEqual(args.slice(4, -1), ['--win', 'nsis', '--x64', '--publish', 'never'])
      const directory = args.at(-1).split('=')[1]
      await writeFile(join(directory, ${JSON.stringify(name)}), 'installer fixture')
    }
    console.log(args[0])
  `,
  )

  const build = () =>
    spawnSync(
      process.execPath,
      [script, '--private-key', keyPath, '--destination', destination],
      {
        encoding: 'utf8',
        env: {
          ...process.env,
          npm_execpath: pnpm,
          PRINT_STUDIO_UPDATE_PRIVATE_KEY: 'not-for-build',
        },
      },
    )

  function entrySignedBy(key, currentVersion = '0.0.0') {
    const manifest = JSON.stringify({ version: currentVersion })
    const signature = sign(null, Buffer.from(manifest), key).toString('base64')
    return JSON.stringify({ manifest, signature })
  }

  const unrelatedKey = generateKeyPairSync('ed25519').privateKey
  const oldEntry = entrySignedBy(unrelatedKey)
  await writeFile(entryPath, oldEntry)
  const wrongKey = build()
  assert.notEqual(wrongKey.status, 0)
  assert.match(wrongKey.stderr, /does not match the signing key/)
  assert.equal(wrongKey.stdout, '')
  assert.equal(await readFile(entryPath, 'utf8'), oldEntry)

  const newerEntry = entrySignedBy(privateKey, '999999999.0.0')
  await writeFile(entryPath, newerEntry)
  const downgrade = build()
  assert.notEqual(downgrade.status, 0)
  assert.match(downgrade.stderr, /must be newer than the published version/)
  assert.equal(downgrade.stdout, '')
  assert.equal(await readFile(entryPath, 'utf8'), newerEntry)

  await writeFile(entryPath, entrySignedBy(privateKey))
  const lock = join(destination, '.update-publish.lock')
  await writeFile(lock, '')
  const concurrent = build()
  assert.notEqual(concurrent.status, 0)
  assert.match(concurrent.stderr, /already in progress/)
  assert.deepEqual(
    new Set(await readdir(destination)),
    new Set(['.update-publish.lock', 'update.json']),
  )
  await unlink(lock)

  const result = build()
  assert.equal(result.status, 0, result.stderr)
  assert.deepEqual(
    new Set(await readdir(destination)),
    new Set([`${name}.update.json`, name, 'update.json']),
  )
  const entry = await readFile(entryPath, 'utf8')
  assert.equal(
    entry,
    await readFile(join(destination, `${name}.update.json`), 'utf8'),
  )
  const { manifest, signature } = JSON.parse(entry)
  const parsed = JSON.parse(manifest)
  assert.equal(parsed.version, version)
  const exe = await readFile(join(destination, name))
  assert.equal(parsed.sha512, createHash('sha512').update(exe).digest('hex'))
  assert.ok(
    verify(
      null,
      Buffer.from(manifest),
      publicKey,
      Buffer.from(signature, 'base64'),
    ),
  )

  const duplicate = build()
  assert.notEqual(duplicate.status, 0)
  assert.match(duplicate.stderr, /already exists/)
  assert.equal(duplicate.stdout, '')
  assert.equal(await readFile(entryPath, 'utf8'), entry)
})
