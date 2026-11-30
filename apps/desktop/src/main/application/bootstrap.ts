import { app, dialog } from 'electron'

import { migratePortableData } from '../infrastructure/storage/portable-data'
import { getDevelopmentOrigin } from '../interaction/window-registry'
import { createApplicationLifecycle } from './lifecycle'
import { resolvePortableExecutable } from './portable-executable'
import { resetClientProfile } from './reset-profile'
import { createClientRuntime } from './runtime'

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

    return createClientRuntime({
      developmentOrigin: getDevelopmentOrigin(
        app.isPackaged,
        process.env.PRINT_STUDIO_DEV_ORIGIN,
      ),
      portableExecutable,
      requestQuit: () => app.quit(),
      requestReset({ clearLogs, restart }) {
        lifecycle.reset(() =>
          resetClientProfile({
            clearLogs,
            portableExecutable,
            restart,
            userData,
          }),
        )
      },
      root: app.getAppPath(),
      storageDirectory: userData,
      userData,
      version: app.getVersion(),
    })
  })
}
