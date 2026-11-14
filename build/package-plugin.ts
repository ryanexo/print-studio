import type { Plugin } from 'vite'

import { readFileSync } from 'node:fs'

import { createLibManifest } from './lib-manifest.ts'

const libReadmeUrl = new URL('../lib/README.md', import.meta.url)

export function packagePlugin(): Plugin {
  return {
    generateBundle() {
      const { version } = JSON.parse(
        readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
      )

      if (typeof version !== 'string' || version.trim() === '') {
        throw new Error('Root package.json must declare a library version')
      }

      this.emitFile({
        fileName: 'package.json',
        source: `${JSON.stringify(createLibManifest(version), null, 2)}\n`,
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
