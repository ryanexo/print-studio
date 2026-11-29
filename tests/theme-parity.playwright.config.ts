import { defineConfig } from '@playwright/test'

import frameConfig from './frame.playwright.config'

export default defineConfig(frameConfig, { testMatch: 'theme-parity.e2e.ts' })
