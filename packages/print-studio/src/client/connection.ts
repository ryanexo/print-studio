import type { PluginDefinition } from '@/designer/plugins/types'

import { trans } from '@/locales/runtime'

import type { DesktopClient, DesktopClientOptions } from './transport'

import { createConnectionPlugin } from './plugin'
import { createDesktopClient, DesktopClientError } from './transport'
import { mountConnectionView } from './view'

/** 连接界面的挂载选项。 */
export interface ConnectionViewOptions {
  /** 指定容器时嵌入页面，缺省时打开独立弹窗。 */
  container?: HTMLElement
  /** 接收界面运行错误；操作失败也会在界面内显示。 */
  onError?: (error: unknown) => void
}

/** 已挂载连接界面的句柄，用于控制单个界面实例的生命周期。 */
export interface ConnectionViewHandle {
  /** 关闭当前界面，保留共享连接。 */
  close(): void
  /** 供调用方读取挂载结果的宿主元素。 */
  readonly element: HTMLElement
}

/** 在底层打印连接上提供可选界面和设计器插件。调用 `dispose()` 会一并关闭此实例打开的界面。 */
export interface PrintConnection extends DesktopClient {
  /**
   * 打开连接状态与配对界面。可多次调用，各界面共享同一连接。
   *
   * @param options - 弹窗或容器挂载选项。
   * @returns 可独立关闭的界面句柄。
   * @throws 连接已释放或界面无法挂载时抛出异常。
   */
  open(options?: ConnectionViewOptions): ConnectionViewHandle
  /** 可选设计器面板，卸载插件不会销毁连接。 */
  readonly plugin: PluginDefinition
}

/**
 * 创建网页打印连接；连接、配对、状态订阅和界面共享同一实例。
 *
 * @param options - 地址、凭据存储和重连选项。
 * @returns 打印连接；使用完毕后调用 `dispose()`。
 *
 * @example
 * ```ts
 * const connection = createPrintConnection()
 * const view = connection.open()
 * view.close()
 * connection.dispose()
 * ```
 */
export function createPrintConnection(
  options: DesktopClientOptions = {},
): PrintConnection {
  const client = createDesktopClient(options)
  const views = new Set<ConnectionViewHandle>()
  let disposed = false

  const connection: PrintConnection = {
    ...client,
    dispose() {
      if (disposed) {
        return
      }
      disposed = true
      for (const view of views) {
        view.close()
      }
      client.dispose()
    },
    open(viewOptions = {}) {
      if (disposed) {
        throw new DesktopClientError(trans('client.error.disposed'))
      }
      const handle = mountConnectionView(client, viewOptions, () =>
        views.delete(handle),
      )
      views.add(handle)
      return handle
    },
    get plugin() {
      return plugin
    },
  }
  const plugin = createConnectionPlugin(connection)
  return connection
}
