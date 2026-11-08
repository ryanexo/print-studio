import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  fullyParallel: true,
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  testDir: '.',
  testMatch: '**/*.e2e.ts',
  timeout: 60000,
  use: {
    baseURL: 'http://127.0.0.1:4174',
    trace: 'retain-on-failure',
    viewport: { height: 1000, width: 1440 },
  },
  webServer: {
    command:
      'pnpm exec vitepress preview docs/lib --host 127.0.0.1 --port 4174',
    cwd: process.cwd(),
    reuseExistingServer: !process.env.CI,
    url: 'http://127.0.0.1:4174',
  },
})
