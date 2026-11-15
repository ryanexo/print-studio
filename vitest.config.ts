import { defineConfig, mergeConfig } from 'vitest/config'

import { designerFramePlugin } from './build/designer-frame-plugin.ts'
import { createSharedConfig } from './build/shared-config.ts'

export default mergeConfig(
  createSharedConfig(),
  defineConfig({
    test: {
      setupFiles: ['./tests/vitest.setup.ts'],
    },
    plugins: [designerFramePlugin()],
  }),
)
