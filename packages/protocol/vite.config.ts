import { createLibraryConfig } from '@printstack/vite-plugins/library-config'

export default createLibraryConfig({
  external: [/^node:/, 'ws'],
  library: { entry: { index: 'src/index.ts', node: 'src/node.ts' } },
})
