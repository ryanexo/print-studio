import { defineConfig } from '@playwright/test'

import frameConfig from './frame.playwright.config'

export default defineConfig(frameConfig, {
  testMatch: 'tutorials.e2e.ts',
  timeout: 180000,
})
