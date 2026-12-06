import { defineConfig } from '@playwright/test'

export default defineConfig({
  expect: { timeout: 15000 },
  outputDir: '../../../test-results/print-studio',
  testDir: '.',
  testMatch: '*.e2e.ts',
  timeout: 60000,
  // Node 侧测试直接加载发布包；浏览器侧由 Vite 解析源码别名。
  tsconfig: '../../../tsconfig.json',
  use: {
    baseURL: 'http://127.0.0.1:5190',
    viewport: { height: 1000, width: 1440 },
  },
  webServer: {
    command:
      'pnpm typecheck:tests && node node_modules/vite/bin/vite.js --config tests/vite.config.ts --host 127.0.0.1 --port 5190 --strictPort',
    cwd: import.meta.dirname + '/..',
    gracefulShutdown: { signal: 'SIGTERM', timeout: 5000 },
    reuseExistingServer: false,
    stdout: 'pipe',
    timeout: 120000,
    url: 'http://127.0.0.1:5190/tests/standalone.html',
  },
})
