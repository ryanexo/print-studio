import { cp } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

import { stageBuild } from '../../../scripts/stage-build.mjs'

await cp(
  new URL('../src/styles/', import.meta.url),
  new URL('../dist/styles/', import.meta.url),
  { recursive: true },
)
await stageBuild(fileURLToPath(new URL('../', import.meta.url)), 'print-studio')
