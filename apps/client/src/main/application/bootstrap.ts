import { app, dialog } from 'electron'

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
      requestQuit: () => app.quit(),
      root: app.getAppPath(),
      userData: app.getPath('userData'),
      version: app.getVersion(),
    }),
  )
}
