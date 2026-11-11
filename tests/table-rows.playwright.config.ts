import { defineConfig } from '@playwright/test'

import frameConfig from './frame.playwright.config'

export default defineConfig(frameConfig, { testMatch: 'table-rows.e2e.ts' })
