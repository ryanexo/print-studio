import { spawnSync } from 'node:child_process'
import { appendFile, mkdir, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import semver from 'semver'

const root = fileURLToPath(new URL('../', import.meta.url))
const packages = ['protocol', 'print-studio', 'bridge']
const registry = 'https://registry.npmjs.org/'

export async function releasePlan(manifests, fetchRegistry = fetch) {
  const plan = []
  for (const manifest of manifests) {
    const { directory, name, version } = manifest
    if (!semver.valid(version)) {
      throw new Error(`Invalid version for ${name}: ${version}`)
    }
    const response = await fetchRegistry(
      new URL(encodeURIComponent(name), registry),
      {
        headers: { accept: 'application/vnd.npm.install-v1+json' },
        signal: AbortSignal.timeout(30000),
      },
    )
    let metadata
    if (response.status === 404) {
      metadata = { 'dist-tags': {}, versions: {} }
    } else {
      if (!response.ok) {
        throw new Error(
          `Registry lookup failed for ${name}: HTTP ${response.status}`,
        )
      }
      metadata = await response.json()
      if (!metadata.versions || !metadata['dist-tags']) {
        throw new Error(`Invalid registry metadata for ${name}`)
      }
    }
    if (Object.hasOwn(metadata.versions, version)) {
      console.log(`${name}@${version} is already published`)
      continue
    }
    const tag = semver.prerelease(version) ? 'next' : 'latest'
    const taggedVersion = metadata['dist-tags'][tag]
    if (
      taggedVersion &&
      (!semver.valid(taggedVersion) || !semver.gt(version, taggedVersion))
    ) {
      throw new Error(
        `${name}@${version} would move ${tag} backwards from ${taggedVersion}`,
      )
    }
    plan.push({ directory, name, tag, version })
  }
  return plan
}

function run(command, args, cwd) {
  const result = spawnSync(command, args, {
    cwd,
    shell: process.platform === 'win32',
    stdio: 'inherit',
  })
  if (result.error) throw result.error
  if (result.status !== 0) {
    throw new Error(`${command} failed (${result.signal ?? result.status})`)
  }
}

async function main() {
  const phase = process.argv[2]
  if (!['check', 'publish'].includes(phase)) {
    throw new Error('Usage: node scripts/publish-packages.mjs <check|publish>')
  }
  const manifests = await Promise.all(
    packages.map(async (directory) => {
      const path = join(root, 'packages', directory, 'package.json')
      const manifest = JSON.parse(await readFile(path, 'utf8'))
      return { ...manifest, directory }
    }),
  )
  const plan = await releasePlan(manifests)
  console.log(
    `Packages to publish: ${plan.map(({ name, version }) => `${name}@${version}`).join(', ') || 'none'}`,
  )
  if (phase === 'check') {
    if (process.env.GITHUB_OUTPUT) {
      await appendFile(process.env.GITHUB_OUTPUT, `needed=${plan.length > 0}\n`)
    }
    return
  }
  const output = join(tmpdir(), 'print-studio-release')
  await mkdir(output, { recursive: true })
  for (const { directory, tag } of plan) {
    const archive = join(output, `${directory}.tgz`)
    run('pnpm', ['pack', '--out', archive], join(root, 'packages', directory))
    run(
      'npm',
      [
        'publish',
        archive,
        '--access',
        'public',
        '--tag',
        tag,
        '--registry',
        registry,
      ],
      root,
    )
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main().catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
}
