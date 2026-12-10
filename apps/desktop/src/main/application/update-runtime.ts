import type { ClientServices, RuntimeEnvironment } from './runtime-services'
import type { ServiceContainer } from './service-container'

import {
  createUpdateVerifier,
  openUpdateStaging,
} from '../infrastructure/update/staged-installer'
import { createDesktopUpdate } from '../services/desktop-update'

/** 以选定的信任根装配离线升级；验证模式不允许移交安装。 */
export function registerUpdateService(
  services: ServiceContainer<ClientServices>,
  environment: RuntimeEnvironment,
): void {
  services.register(
    'update',
    ['desktop', 'diagnostics', 'queue'],
    async ({ desktop, diagnostics, queue }) => {
      const { requestUpdate, update } = environment
      let verifyOffer: ReturnType<typeof createUpdateVerifier> | undefined
      let createInstaller:
        Awaited<ReturnType<typeof openUpdateStaging>> | undefined
      const log = (error: unknown) => {
        diagnostics.record({
          details: { reason: String(error) },
          domain: 'app',
          level: 'error',
          message: '离线升级失败',
        })
        console.error(error)
      }
      if (update && (update.mode === 'verify' || requestUpdate)) {
        try {
          verifyOffer = createUpdateVerifier(update.publicKey)
          createInstaller = await openUpdateStaging(environment.userData, log)
        } catch (error) {
          log(error)
        }
      }
      return createDesktopUpdate({
        createInstaller: () => {
          if (!createInstaller) {
            throw new Error('离线升级暂存不可用')
          }
          return createInstaller()
        },
        currentVersion: update?.currentVersion ?? environment.version,
        log,
        onOffer: desktop.focusForAttention,
        publish: () => desktop.publish('update:changed', undefined),
        requestInstall:
          update?.mode === 'install' && requestUpdate
            ? (launch) => {
                if (queue.hasUnfinishedJobs()) {
                  return 'busy'
                }
                requestUpdate(launch)
                // 同一主进程同步调用内锁住接单，不让新任务穿过空队列检查。
                void queue.stop().catch(log)
                return 'started'
              }
            : undefined,
        verifyOffer: createInstaller ? verifyOffer : undefined,
      })
    },
    (update) => update.close(),
  )
}
