import type { Plugin } from 'vite'

import { readFileSync } from 'node:fs'

import { createLibManifest } from './lib-manifest.ts'

const libReadmeUrl = new URL('../README.md', import.meta.url)

export function packagePlugin(): Plugin {
  return {
    generateBundle() {
      const manifest = createLibManifest()

      if (
        typeof manifest.version !== 'string' ||
        manifest.version.trim() === ''
      ) {
        throw new Error('SDK package.json must declare a library version')
      }

      this.emitFile({
        fileName: 'package.json',
        source: `${JSON.stringify(manifest, null, 2)}\n`,
        type: 'asset',
      })
      this.emitFile({
        fileName: 'README.md',
        source: readFileSync(libReadmeUrl, 'utf8'),
        type: 'asset',
      })
    },
    name: 'print-studio-package',
  }
}
