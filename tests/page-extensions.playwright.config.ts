import { defineConfig } from '@playwright/test'

import frameConfig from './frame.playwright.config'

export default defineConfig(frameConfig, {
  testMatch: 'page-extensions.e2e.ts',
})
