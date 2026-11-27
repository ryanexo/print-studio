import { cp, rm } from 'node:fs/promises'

const release = new URL('../../../dist/lib/', import.meta.url)
await rm(release, { force: true, recursive: true })
await cp(
  new URL('../src/styles/', import.meta.url),
  new URL('../dist/styles/', import.meta.url),
  { recursive: true },
)
await cp(new URL('../dist/', import.meta.url), release, { recursive: true })
