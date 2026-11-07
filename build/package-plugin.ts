import type { Plugin } from 'vite'

import { readFileSync } from 'node:fs'

export function packagePlugin(): Plugin {
  return {
    generateBundle() {
      const manifest = JSON.parse(
        readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
      )
      const {
        devDependencies: _devDependencies,
        files: _files,
        private: _private,
        scripts: _scripts,
        ...metadata
      } = manifest
      const exports = JSON.parse(
        JSON.stringify(metadata.exports).replaceAll('./lib/', './'),
      )
      this.emitFile({
        fileName: 'package.json',
        source: `${JSON.stringify(
          {
            ...metadata,
            exports,
            main: metadata.main.replace('./lib/', './'),
            module: metadata.module.replace('./lib/', './'),
            types: metadata.types.replace('./lib/', './'),
          },
          null,
          2,
        )}\n`,
        type: 'asset',
      })
      this.emitFile({
        fileName: 'README.md',
        source: readFileSync(
          new URL('../docs/lib-README.md', import.meta.url),
          'utf8',
        ),
        type: 'asset',
      })
    },
    name: 'print-studio-package',
  }
}
