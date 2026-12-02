import type { ElectronApplication } from 'playwright'

import { test as base } from '@playwright/test'
import { mkdtempDisposable } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'

import {
  prepareSmokeProfile,
  selectSmokePort,
} from '../scripts/smoke-profile.mjs'

const desktopDirectory = resolve(import.meta.dirname, '..')
const desktopRequire = createRequire(join(desktopDirectory, 'package.json'))

/** 提供使用独立配置和连接端口的桌面客户端，测试结束后回收应用及用户数据。 */
export const test = base.extend<{
  desktop: { app: ElectronApplication; port: number }
}>({
  // oxlint-disable-next-line no-empty-pattern -- Playwright 通过解构参数识别 fixture 依赖。
  desktop: async ({}, use) => {
    await using profile = await mkdtempDisposable(
      join(tmpdir(), 'print-studio-e2e-'),
    )
    const port = await selectSmokePort()
    await prepareSmokeProfile(profile.path, port)
    const app = await electron.launch({
      args: ['.', `--user-data-dir=${profile.path}`],
      cwd: desktopDirectory,
      executablePath: desktopRequire('electron') as string,
    })
    try {
      await use({ app, port })
    } finally {
      try {
        await app.evaluate(({ BrowserWindow }) => {
          for (const window of BrowserWindow.getAllWindows()) {
            window.destroy()
          }
        })
      } finally {
        await app.close()
      }
    }
  },
})
