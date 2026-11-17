import { defineConfig } from '@playwright/test'

import frameConfig from './frame.playwright.config'

export default defineConfig(frameConfig, {
  testMatch: 'editor-interactions.e2e.ts',
})
