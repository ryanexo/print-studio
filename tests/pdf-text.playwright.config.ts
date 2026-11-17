import { defineConfig } from '@playwright/test'

import frameConfig from './frame.playwright.config'

export default defineConfig(frameConfig, {
  testMatch: 'pdf-text.e2e.ts',
  use: { baseURL: 'http://127.0.0.1:5194' },
  webServer: {
    command: 'pnpm dev --host 127.0.0.1 --port 5194 --strictPort',
    reuseExistingServer: false,
    url: 'http://127.0.0.1:5194',
  },
})
