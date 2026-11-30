import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const rootDir = fileURLToPath(new URL('..', import.meta.url))
const testsDirs = [
  path.join(rootDir, 'tests'),
  ...['apps', 'packages'].flatMap((group) => {
    const groupDir = path.join(rootDir, group)
    return readdirSync(groupDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => path.join(groupDir, entry.name, 'tests'))
      .filter((directory) => existsSync(directory))
  }),
]

function findPlaywrightConfigs(dir) {
  const configs = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      configs.push(...findPlaywrightConfigs(fullPath))
    } else if (/(^|\.)playwright\.config\.ts$/.test(entry.name)) {
      configs.push(fullPath)
    }
  }
  return configs.sort()
}

const configs = testsDirs.flatMap((directory) =>
  findPlaywrightConfigs(directory),
)
if (configs.length === 0) {
  console.error('No playwright.config.ts found in the test directories')
  process.exit(1)
}

const cli = path.join(
  path.dirname(require.resolve('playwright/package.json')),
  'cli.js',
)
const extraArgs = process.argv.slice(2)
const failed = []

for (const config of configs) {
  const label = path.relative(rootDir, config)
  console.log(`\n=== ${label} ===`)
  const result = spawnSync(
    process.execPath,
    [cli, 'test', '--config', config, ...extraArgs],
    {
      cwd: rootDir,
      stdio: 'inherit',
    },
  )
  if (result.error) {
    console.error(result.error.message)
  }
  if (result.status !== 0) {
    failed.push(label)
  }
}

console.log(
  `\n=== Summary: ${configs.length - failed.length}/${configs.length} suites passed ===`,
)
if (failed.length > 0) {
  for (const label of failed) {
    console.error(`Failed: ${label}`)
  }
  process.exit(1)
}
