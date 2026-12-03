import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cp, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const require = createRequire(import.meta.url)
const semver = require('semver')

const packageNames = ['protocol', 'print-studio', 'bridge']
const toolNames = ['typescript', 'vite', '@tailwindcss/vite', '@types/node']

const pnpmCli = process.env.npm_execpath
if (!pnpmCli) {
  throw new Error('Run this script with pnpm packages:verify')
}
const pnpm = /\.(?:c?js|mjs)$/.test(pnpmCli) ? process.execPath : pnpmCli
const pnpmPrefix = pnpm === process.execPath ? [pnpmCli] : []

function run(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, stdio: 'inherit' })
  if (result.error) {
    throw result.error
  }
  if (result.status !== 0) {
    throw new Error(
      `${command} ${args.join(' ')} failed (${result.signal ?? result.status})`,
    )
  }
}

function runPnpm(cwd, ...args) {
  run(pnpm, [...pnpmPrefix, ...args], cwd)
}

async function readManifest(dir) {
  return JSON.parse(await readFile(join(dir, 'package.json'), 'utf8'))
}

async function installConsumer(dir) {
  await cp(join(root, 'tests/package-consumer'), dir, { recursive: true })
  const typeFixture = join(dir, 'consumer.ts')
  await Promise.all(
    ['mts', 'cts'].map((ext) => cp(typeFixture, join(dir, `consumer.${ext}`))),
  )

  const dependencies = {}
  const manifests = new Map()
  for (const name of packageNames) {
    const packageDir = join(root, 'packages', name)
    const manifest = await readManifest(packageDir)
    const archive = `${name}.tgz`
    runPnpm(
      packageDir,
      'pack',
      '--out',
      join(dir, archive),
      '--reporter',
      'silent',
    )
    dependencies[manifest.name] = `file:./${archive}`
    manifests.set(name, manifest)
  }

  const workspace = await readManifest(root)
  const studio = manifests.get('print-studio')
  const devDependencies = Object.fromEntries(
    toolNames.map((name) => [name, workspace.devDependencies[name]]),
  )
  devDependencies.tailwindcss = studio.dependencies.tailwindcss
  // Test the published entries with the Vue version used to build them.
  devDependencies.vue = require('vue/package.json').version
  await writeFile(
    join(dir, 'package.json'),
    JSON.stringify({
      dependencies,
      devDependencies,
      name: 'package-consumer',
      private: true,
      type: 'module',
    }),
  )
  await writeFile(
    join(dir, 'pnpm-workspace.yaml'),
    `packages: []\noverrides: ${JSON.stringify(dependencies)}\n`,
  )
  runPnpm(dir, 'install', '--ignore-scripts', '--no-frozen-lockfile')
  return new Map(
    [...manifests.values()].map(({ name, version }) => [name, version]),
  )
}

async function verifyPublishedManifests(dir, versions) {
  const installed = join(dir, 'node_modules')
  const bridge = await readManifest(join(installed, '@printstack/bridge'))
  for (const [name, range] of [
    ['@printstack/protocol', bridge.dependencies?.['@printstack/protocol']],
    [
      '@printstack/print-studio',
      bridge.peerDependencies?.['@printstack/print-studio'],
    ],
  ]) {
    assert.ok(
      range && semver.satisfies(versions.get(name), range),
      `${name}: invalid published range ${range}`,
    )
  }
  assert.equal(
    bridge.peerDependenciesMeta?.['@printstack/print-studio']?.optional,
    true,
  )

  for (const name of versions.keys()) {
    const files = await readdir(join(installed, name))
    assert.ok(
      !files.includes('src'),
      `${name}: source directory must not be published`,
    )
  }
}

async function verifyCss(dir) {
  runPnpm(dir, 'exec', 'vite', 'build')
  const assets = join(dir, 'dist/assets')
  const cssFiles = await readdir(assets)
  for (const [name, rules] of [
    [
      'theme',
      [
        /\.bg-panel\s*\{[^}]*background-color:\s*var\(--color-panel\)/,
        /\.text-ink\s*\{[^}]*color:\s*var\(--color-ink\)/,
      ],
    ],
    ['design-system', [/\.t-button/, /--color-panel:/]],
  ]) {
    const filename = cssFiles.find(
      (file) => file.startsWith(`${name}-`) && file.endsWith('.css'),
    )
    assert.ok(filename, `Missing ${name} CSS output`)
    const css = await readFile(join(assets, filename), 'utf8')
    for (const rule of rules) {
      assert.match(css, rule)
    }
  }
}

const temp = await mkdtemp(join(tmpdir(), 'print-studio-package-'))
try {
  const versions = await installConsumer(temp)
  await verifyPublishedManifests(temp, versions)
  run(process.execPath, ['check.mjs'], temp)
  runPnpm(temp, 'exec', 'tsc', '-p', 'tsconfig.json')
  await verifyCss(temp)
  console.log('Packed consumer validation passed')
} finally {
  await rm(temp, { force: true, recursive: true })
}
