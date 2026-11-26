import { app, dialog } from 'electron'

import { getDevelopmentOrigin } from '../interaction/window-registry'
import { createApplicationLifecycle } from './lifecycle'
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
  void lifecycle.start(() =>
    createClientRuntime({
      developmentOrigin: getDevelopmentOrigin(
        app.isPackaged,
        process.env.PRINT_STUDIO_DEV_ORIGIN,
      ),
      requestQuit: () => app.quit(),
      root: app.getAppPath(),
      userData: app.getPath('userData'),
      version: app.getVersion(),
    }),
  )
}
