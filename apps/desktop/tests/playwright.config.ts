import { defineConfig } from '@playwright/test'

export default defineConfig({
  expect: { timeout: 15000 },
  outputDir: '../../../test-results/desktop',
  testDir: '.',
  testMatch: '*.e2e.ts',
  timeout: 60000,
})
