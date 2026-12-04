import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: '.',
  testMatch: '**/*.e2e.ts',
  use: {
    baseURL: 'http://localhost:5176',
    viewport: { height: 900, width: 1440 },
  },
  webServer: [
    {
      command: 'pnpm --filter @printstack/example-server dev',
      reuseExistingServer: !process.env.CI,
      timeout: 120000,
      url: 'http://localhost:3001/api/templates',
    },
    {
      command: 'pnpm --filter @printstack/example-web dev',
      reuseExistingServer: !process.env.CI,
      timeout: 120000,
      url: 'http://localhost:5176',
    },
  ],
  workers: 1,
})
