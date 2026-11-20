import { configDefaults, defineConfig, mergeConfig } from 'vitest/config'

import { designerFramePlugin } from './packages/print-studio/build/designer-frame-plugin.ts'
import { createSharedConfig } from './packages/print-studio/build/shared-config.ts'

export default mergeConfig(
  createSharedConfig(),
  defineConfig({
    plugins: [designerFramePlugin()],
    test: {
      exclude: [...configDefaults.exclude, '**/dist/**', '**/.turbo/**'],
      setupFiles: ['./tests/vitest.setup.ts'],
    },
  }),
)
