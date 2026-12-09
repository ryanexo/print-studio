import type { PrintClient } from '@printstack/bridge'
import type { PluginDefinition } from '@printstack/print-studio'

import { PrintClientError } from '@printstack/bridge'
import { createPluginLocale } from '@printstack/print-studio'

const locale = createPluginLocale('designer-web:desktop', {
  'en-US': {
    authorize: 'Authorize desktop printing…',
    authorized: 'Desktop printing authorized',
    code: 'Enter the six-digit pairing code from the desktop client',
    print: 'Print with desktop client',
    queued: 'Print job submitted',
    required: 'Choose File → Authorize desktop printing first',
    unsupported: 'This desktop client does not support printing',
  },
  'zh-CN': {
    authorize: '授权桌面打印…',
    authorized: '桌面打印已授权',
    code: '请输入桌面客户端生成的六位配对码',
    print: '通过桌面客户端打印',
    queued: '打印任务已提交',
    required: '请先在「文件」菜单选择「授权桌面打印…」',
    unsupported: '此桌面客户端未提供打印功能',
  },
})

/** 配对必须由用户从文件菜单发起，不改变浏览器打印的默认目标。 */
export function createDesktopMenu(
  client: Pick<PrintClient, 'capabilities' | 'connect' | 'pair'>,
): PluginDefinition {
  return {
    manifest: {
      apiVersion: '1.0',
      commands: ['output.print'],
      dependencies: [{ id: 'print-client' }],
      id: locale.id,
      permissions: ['commands', 'locales', 'ui'],
      version: '1.0.0',
    },
    setup(ctx) {
      ctx.locales.register(locale)
      async function connectForPrint() {
        const state = await client.connect()
        if (ctx.signal.aborted) {
          return
        }
        if (!client.capabilities.print) {
          ctx.ui.toast(locale.trans('unsupported'), 'error')
          return
        }
        return state
      }
      ctx.menu.add({
        group: 'file',
        id: 'designer-web.desktop.authorize',
        order: 22,
        async run() {
          const state = await connectForPrint()
          if (!state) {
            return
          }
          if (state !== 'ready') {
            try {
              await client.pair()
            } catch (error) {
              if (
                !(error instanceof PrintClientError) ||
                error.code !== 'PAIRING_CODE_REQUIRED'
              ) {
                throw error
              }
              if (ctx.signal.aborted) {
                return
              }
              const code = window.prompt(locale.trans('code'))
              if (code === null) {
                return
              }
              await client.pair(code.trim())
            }
          }
          if (!ctx.signal.aborted) {
            ctx.ui.toast(locale.trans('authorized'), 'success')
          }
        },
        get title() {
          return locale.trans('authorize')
        },
      })
      ctx.menu.add({
        group: 'file',
        id: 'designer-web.desktop.print',
        order: 23,
        async run() {
          const state = await connectForPrint()
          if (!state) {
            return
          }
          if (state === 'authorization-required') {
            ctx.ui.toast(locale.trans('required'), 'info')
            return
          }
          await ctx.commands.execute('output.print', undefined, {
            signal: ctx.signal,
            target: 'desktop',
          })
          if (!ctx.signal.aborted) {
            ctx.ui.toast(locale.trans('queued'), 'success')
          }
        },
        get title() {
          return locale.trans('print')
        },
      })
    },
  }
}
