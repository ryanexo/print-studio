import type { PrintDocument } from '@printstack/print-studio/core'
import type { createDesktopPrinting } from './desktop-printing'

type Template = {
  id: string
  name: string
  description: string
  document: PrintDocument
}
type Order = { orderNo: string; details: unknown[] }

export const actions = {
  save: '保存模板',
  preview: '网页预览',
  print: '网页打印',
  desktopPreview: '客户端预览打印',
  desktopSilent: '客户端静默打印',
} as const
export type Action = keyof typeof actions
export const actionKeys = Object.keys(actions) as Action[]

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error)
}

export async function mountOrderPrinting(
  el: HTMLElement,
  signal: AbortSignal,
  report: (message: string) => void,
) {
  async function request<T>(path: string, init?: RequestInit): Promise<T> {
    const response = await fetch(`/api${path}`, { ...init, signal })
    if (!response.ok)
      throw new Error(`${path} 请求失败（HTTP ${response.status}）`)
    return (await response.json()) as T
  }

  // 使用示例后端已有的生产合同和第一张生产订单。
  let saved = await request<Template>('/templates/contract')
  const order = await request<Order>('/orders/1')
  const input = { order, items: order.details }
  const [{ createDesigner }, { createPrinter }] = await Promise.all([
    import('@printstack/print-studio'),
    import('@printstack/print-studio/printer'),
  ])
  signal.throwIfAborted()

  const studio = createDesigner({
    initialDocument: saved.document,
    storage: false,
    onSave: async (document) => {
      saved = await request<Template>(
        `/templates/${encodeURIComponent(saved.id)}`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: saved.name,
            description: saved.description,
            document,
          }),
        },
      )
      report(`已保存「${saved.name}」`)
    },
  })
  const printer = createPrinter()
  let desktop: ReturnType<typeof createDesktopPrinting> | undefined
  function dispose() {
    signal.removeEventListener('abort', dispose)
    desktop?.dispose()
    printer.dispose()
    studio.dispose()
  }
  signal.addEventListener('abort', dispose, { once: true })
  try {
    await studio.mount({ el })
    signal.throwIfAborted()
  } catch (error) {
    if (!signal.aborted) dispose()
    throw error
  }
  report(
    `已加载「${saved.name}」；订单 ${order.orderNo}，共 ${order.details.length} 条明细`,
  )

  let busy = false
  return {
    async run(action: Action) {
      if (busy || signal.aborted) return
      busy = true
      try {
        switch (action) {
          case 'save':
            await studio.document.save()
            break
          case 'preview': {
            const { warnings } = await printer.preview(saved.document, input)
            report(warnings[0] ?? '已打开网页预览')
            break
          }
          case 'print': {
            const { warnings } = await printer.print(saved.document, input)
            report(warnings[0] ?? '已调起浏览器打印')
            break
          }
          case 'desktopPreview':
          case 'desktopSilent':
            if (!desktop) {
              const { createDesktopPrinting } =
                await import('./desktop-printing')
              signal.throwIfAborted()
              desktop = createDesktopPrinting()
            }
            report(
              await desktop.print(
                saved.document,
                input,
                action === 'desktopPreview' ? 'preview' : 'silent',
                report,
                signal,
              ),
            )
            break
        }
      } catch (error) {
        if (!signal.aborted) report(errorMessage(error))
      } finally {
        busy = false
      }
    },
  }
}
