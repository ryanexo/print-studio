import type { PluginDefinition } from '@printstack/print-studio'
import type { PrintTarget } from '@printstack/print-studio/printer'

import type { PrintClient } from './client/index'
import type { PrintJob, SubmitOptions } from './contracts'

import { failure, PrintClientError } from './client/error'

/** 桌面打印目标接受 SDK 提交选项，模板在桌面端渲染。 */
export type DesktopPrintOptions = SubmitOptions & { render?: 'desktop' }

declare module '@printstack/print-studio/printer' {
  interface PrintTargetTypes {
    desktop: { options: DesktopPrintOptions; result: PrintJob }
  }
}

/** 共享 SDK 由调用方管理，卸载插件不会关闭它。 */
export interface PrintPluginOptions {
  client: PrintClient
  defaultTarget?: 'browser' | 'desktop'
}

/** 为无 UI 打印器或设计器插件创建桌面打印目标。 */
export function createPrintTarget({
  client,
  defaultTarget,
}: PrintPluginOptions): PrintTarget<PrintJob> {
  return {
    default: defaultTarget === 'desktop',
    id: 'desktop',
    async print({ document, input, options }) {
      try {
        const {
          copies,
          idempotencyKey,
          options: settings,
          printerId,
          render,
        } = options as DesktopPrintOptions
        if (render !== undefined && render !== 'desktop') {
          throw new PrintClientError(
            'INVALID_PARAMS',
            'Unsupported rendering target: ' + render,
          )
        }
        return await client.print({
          copies,
          document,
          idempotencyKey,
          input,
          options: settings,
          printerId,
        })
      } catch (error) {
        throw failure(error)
      }
    },
  }
}

/** 注册桌面目标，保留 Studio 的内置浏览器输出。 */
export function createPrintPlugin(
  options: PrintPluginOptions,
): PluginDefinition {
  return {
    manifest: {
      apiVersion: '1.0',
      id: 'print-client',
      permissions: ['printing'],
      version: '0.1.0',
    },
    setup(context) {
      context.extensions.contribute({
        apiVersion: '1.0',
        id: 'desktop',
        point: 'designer.print.targets',
        value: createPrintTarget(options),
      })
    },
  }
}
