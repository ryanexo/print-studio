import { createLibraryConfig } from '@printstack/vite-plugins/library-config'

export default createLibraryConfig({
  external: [/^@printstack\/protocol(?:\/|$)/],
  library: { entry: { index: 'src/index.ts', studio: 'src/studio.ts' } },
})
