import { EventEmitter } from 'node:events'

import type {
  ClientRuntimeOptions,
  ClientServices,
  RuntimeEnvironment,
  RuntimeEvents,
} from './runtime-services'

import { createIpcManager } from '../interaction/ipc-manager'
import { registerDesktopServices, registerWorkspace } from './desktop-runtime'
import { registerPrintingServices } from './printing-runtime'
import { createServiceContainer } from './service-container'

/** 装配客户端运行时，并把工作区操作暴露给 Electron 生命周期。 */
export function createClientRuntime(
  environment: RuntimeEnvironment,
  options: ClientRuntimeOptions = {},
) {
  const startup = new AbortController()
  const ipc = createIpcManager()
  const services = createServiceContainer<ClientServices>(() => ipc.dispose())
  const events: RuntimeEvents = new EventEmitter()

  services.register('ipc', [], () => ipc)
  registerDesktopServices(services, environment, events)
  registerPrintingServices(services, environment, options, events)
  registerWorkspace(services, startup.signal, environment)

  return {
    /** 停止启动或运行中的服务；取消仍在加载的首屏。 */
    close() {
      const shutdown = services.close()
      startup.abort()
      return shutdown
    },
    start: services.start,
    /** 读取已启动的工作区生命周期操作。 */
    workspace() {
      return services.get('desktop')
    },
  }
}
