import { defineConfig, devices } from '@playwright/test'

const port = 4311
const origin = `http://127.0.0.1:${port}`

export default defineConfig({
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  testDir: '.',
  testMatch: '**/*.e2e.ts',
  use: { baseURL: origin, trace: 'retain-on-failure' },
  webServer: {
    command: 'pnpm example:serve',
    cwd: process.cwd(),
    env: { EXAMPLE_API_PORT: String(port) },
    url: `${origin}/api/health`,
  },
})
