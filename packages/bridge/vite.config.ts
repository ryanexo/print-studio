import { createLibraryConfig } from '../../vite-plugins/library-config.ts'

export default createLibraryConfig({
  external: [/^@printstack\/protocol(?:\/|$)/],
  library: { entry: { index: 'src/index.ts', studio: 'src/studio.ts' } },
})
