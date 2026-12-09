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
  desktop: {
    readonly app: ElectronApplication
    port: number
    restart(): Promise<ElectronApplication>
  }
  desktopDevelopmentEnv: Record<string, string> | undefined
}>({
  desktop: async ({ desktopDevelopmentEnv }, use) => {
    await using profile = await mkdtempDisposable(
      join(tmpdir(), 'print-studio-e2e-'),
    )
    const port = await selectSmokePort()
    await prepareSmokeProfile(profile.path, port)
    const executable = desktopDevelopmentEnv
      ? undefined
      : process.env.PRINT_STUDIO_E2E_EXECUTABLE
    const args = [`--user-data-dir=${profile.path}`]
    if (!executable) args.unshift('.')
    const env = desktopDevelopmentEnv && {
      ...Object.fromEntries(
        Object.entries(process.env).filter(
          (entry): entry is [string, string] => entry[1] !== undefined,
        ),
      ),
      ...desktopDevelopmentEnv,
    }
    const launch = () =>
      electron.launch({
        args,
        cwd: desktopDirectory,
        env,
        executablePath: executable ?? (desktopRequire('electron') as string),
      })
    let app = await launch()
    const close = async () => {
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
    try {
      await use({
        get app() {
          return app
        },
        port,
        async restart() {
          await close()
          app = await launch()
          return app
        },
      })
    } finally {
      await close()
    }
  },
  desktopDevelopmentEnv: [undefined, { option: true }],
})
