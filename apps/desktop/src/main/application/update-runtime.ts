import type { ClientServices, RuntimeEnvironment } from './runtime-services'
import type { ServiceContainer } from './service-container'

import {
  createUpdateVerifier,
  openUpdateStaging,
} from '../infrastructure/update/staged-installer'
import { createDesktopUpdate } from '../services/desktop-update'

/** 仅为受支持且预置发布公钥的客户端装配离线更新。 */
export function registerUpdateService(
  services: ServiceContainer<ClientServices>,
  environment: RuntimeEnvironment,
): void {
  services.register(
    'update',
    ['desktop', 'diagnostics', 'queue'],
    async ({ desktop, diagnostics, queue }) => {
      let verifyOffer: ReturnType<typeof createUpdateVerifier> | undefined
      let createInstaller:
        Awaited<ReturnType<typeof openUpdateStaging>> | undefined
      const log = (error: unknown) => {
        diagnostics.record(`离线升级失败：${String(error)}`)
        console.error(error)
      }
      if (environment.updatePublicKey && environment.requestUpdate) {
        try {
          verifyOffer = createUpdateVerifier(environment.updatePublicKey)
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
        currentVersion: environment.version,
        log,
        onOffer: desktop.focusForApproval,
        publish: () => desktop.publish('update:changed', undefined),
        requestInstall(launch) {
          if (!environment.requestUpdate) {
            return 'unavailable'
          }
          if (queue.hasUnfinishedJobs()) {
            return 'busy'
          }
          environment.requestUpdate(launch)
          // 同一主进程同步调用内锁住接单，不让新任务穿过空队列检查。
          void queue.stop().catch(log)
          return 'started'
        },
        verifyOffer: createInstaller ? verifyOffer : undefined,
      })
    },
    (update) => update.close(),
  )
}
