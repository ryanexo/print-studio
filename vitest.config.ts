import { defineConfig, mergeConfig } from 'vitest/config'

import { designerFramePlugin } from './build/designer-frame-plugin.ts'
import { createSharedConfig } from './build/shared-config.ts'

export default mergeConfig(
  createSharedConfig(),
  defineConfig({
    plugins: [designerFramePlugin()],
    test: {
      setupFiles: ['./tests/vitest.setup.ts'],
    },
  }),
)
