import { app, dialog } from 'electron'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

import clientMessages from '../../renderer/locales/zh-CN/client.json'
import { migratePortableData } from '../infrastructure/storage/portable-data'
import { getDevelopmentOrigin } from '../interaction/window-registry'
import { createApplicationLifecycle } from './lifecycle'
import { resolvePortableExecutable } from './portable-executable'
import { resetClientProfile } from './reset-profile'
import { createClientRuntime } from './runtime'
import { resolveUpdateConfiguration } from './update-configuration'

declare const __PRINT_STUDIO_UPDATE_PUBLIC_KEY__: string

/** 只有 Windows x64 的 NSIS 安装版支持启动真正的安装。 */
function isInstalledNsis(portableExecutable?: string): boolean {
  return (
    app.isPackaged &&
    process.platform === 'win32' &&
    process.arch === 'x64' &&
    !portableExecutable &&
    existsSync(join(process.resourcesPath, 'print-studio-nsis'))
  )
}

/** 获取单实例锁并启动桌面客户端。 */
export function bootstrap(): void {
  if (!app.requestSingleInstanceLock()) {
    app.quit()
    return
  }

  const lifecycle = createApplicationLifecycle(app, {
    reportShutdownError: console.error,
    reportStartupError(error) {
      console.error(error)
      dialog.showErrorBox('Print Studio', String(error))
    },
  })
  void lifecycle.start(() => {
    const userData = app.getPath('userData')
    const portableExecutable = resolvePortableExecutable({
      executablePath: process.env.PORTABLE_EXECUTABLE_FILE,
      isPackaged: app.isPackaged,
      platform: process.platform,
    })
    migratePortableData(userData, portableExecutable)
    const version = app.getVersion()
    const update = resolveUpdateConfiguration({
      developmentPublicKey: process.env.PRINT_STUDIO_E2E_UPDATE_PUBLIC_KEY,
      developmentVersion: process.env.PRINT_STUDIO_E2E_UPDATE_VERSION,
      installedNsis: isInstalledNsis(portableExecutable),
      packaged: app.isPackaged,
      releasePublicKey: __PRINT_STUDIO_UPDATE_PUBLIC_KEY__,
      version,
    })

    return createClientRuntime({
      developmentOrigin: getDevelopmentOrigin(
        app.isPackaged,
        process.env.PRINT_STUDIO_DEV_ORIGIN,
      ),
      portableExecutable,
      requestQuit: () => app.quit(),
      requestReset({ clearLogs, restart }) {
        lifecycle.quitAfterRelease(() =>
          resetClientProfile({
            clearLogs,
            portableExecutable,
            restart,
            userData,
          }),
        )
      },
      requestUpdate(launch) {
        lifecycle.quitAfterRelease(async (signal) => {
          try {
            await launch(signal)
          } catch (error) {
            if (signal.aborted) {
              throw error
            }
            dialog.showErrorBox(
              clientMessages.update.launchFailedTitle,
              clientMessages.update.launchFailed,
            )
            throw error
          }
        })
      },
      root: app.getAppPath(),
      storageDirectory: userData,
      update,
      userData,
      version,
    })
  })
}
