import { defineConfig } from '@playwright/test'

export default defineConfig({
  expect: { timeout: 15000 },
  testDir: '.',
  testMatch: 'plugin-runtime.e2e.ts',
  timeout: 60000,
  use: {
    baseURL: 'http://127.0.0.1:5190',
    viewport: { height: 1000, width: 1440 },
  },
  webServer: {
    command: 'pnpm dev --host 127.0.0.1 --port 5190',
    reuseExistingServer: true,
    url: 'http://127.0.0.1:5190',
  },
})
