import {
  createBrowserLibraryConfig,
  createLibraryConfig,
} from '@printstack/vite-plugins'
import { defineConfig } from 'vite'

export default defineConfig(({ mode }) => {
  if (mode === 'browser') {
    return createBrowserLibraryConfig({
      entry: 'src/browser.ts',
      fileName: 'bridge',
      name: 'PrintBridge',
    })
  }

  return createLibraryConfig({
    external: [/^@printstack\/protocol(?:\/|$)/],
    library: { entry: { index: 'src/index.ts', studio: 'src/studio.ts' } },
  })
})
