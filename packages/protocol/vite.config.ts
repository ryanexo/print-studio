import {
  createBrowserLibraryConfig,
  createLibraryConfig,
} from '@printstack/vite-plugins'
import { defineConfig } from 'vite'

export default defineConfig(({ mode }) => {
  if (mode === 'browser') {
    return createBrowserLibraryConfig({
      entry: 'src/index.ts',
      fileName: 'protocol',
      name: 'PrintProtocol',
    })
  }

  return createLibraryConfig({
    external: [/^node:/, 'ws'],
    library: { entry: { index: 'src/index.ts', node: 'src/node.ts' } },
  })
})
