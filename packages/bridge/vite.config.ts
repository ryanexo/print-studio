import { createLibraryConfig } from '@printstack/vite-plugins'

export default createLibraryConfig({
  external: [/^@printstack\/protocol(?:\/|$)/],
  library: { entry: { index: 'src/index.ts', studio: 'src/studio.ts' } },
})
