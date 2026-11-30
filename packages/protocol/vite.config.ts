import { createLibraryConfig } from '../../vite-plugins/library-config.ts'

export default createLibraryConfig({
  external: [/^node:/, 'ws'],
  library: { entry: { index: 'src/index.ts', node: 'src/node.ts' } },
})
