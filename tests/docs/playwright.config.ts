import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  fullyParallel: true,
  // 不放在仓库根目录的 test-results 下，避免其他套件清空文档验收产物。
  outputDir: 'test-results',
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
    command: 'pnpm docs:preview --host 127.0.0.1 --port 4174',
    cwd: process.cwd(),
    reuseExistingServer: !process.env.CI,
    url: 'http://127.0.0.1:4174',
  },
  // Playground 会在浏览器内编译并运行示例，限制并发以避免资源竞争。
  workers: 4,
})
