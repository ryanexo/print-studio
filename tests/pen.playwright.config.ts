import { defineConfig } from '@playwright/test'

import frameConfig from './frame.playwright.config'

export default defineConfig(frameConfig, {
  testMatch: 'pen.e2e.ts',
})
