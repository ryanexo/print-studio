import { app, dialog } from 'electron'
import { dirname } from 'node:path'

import { getDevelopmentOrigin } from '../interaction/window-registry'
import { createApplicationLifecycle } from './lifecycle'
import { resolvePortableExecutable } from './portable-executable'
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

    return createClientRuntime({
      developmentOrigin: getDevelopmentOrigin(
        app.isPackaged,
        process.env.PRINT_STUDIO_DEV_ORIGIN,
      ),
      portableExecutable,
      requestQuit: () => app.quit(),
      root: app.getAppPath(),
      storageDirectory: portableExecutable
        ? dirname(portableExecutable)
        : userData,
      userData,
      version: app.getVersion(),
    })
  })
}
