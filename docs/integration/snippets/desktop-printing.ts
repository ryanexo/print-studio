import { createPrintClient, PrintClientError } from '@printstack/bridge'
import type { PrintDocument } from '@printstack/print-studio'

export function createDesktopPrinting() {
  const client = createPrintClient({ account: '生产订单打印教程' })

  async function authorize() {
    if ((await client.connect()) === 'ready') return true
    try {
      await client.pair()
    } catch (error) {
      if (
        !(error instanceof PrintClientError) ||
        error.code !== 'PAIRING_CODE_REQUIRED'
      ) {
        throw error
      }
      const code = window.prompt(
        '请在桌面客户端「网页配对」生成六位配对码，再粘贴到这里。',
      )
      if (code === null) return false
      await client.pair(code.trim())
    }
    return true
  }

  return {
    async print(
      document: PrintDocument,
      input: Record<string, unknown>,
      mode: 'preview' | 'silent',
      report: (message: string) => void,
      signal: AbortSignal,
    ) {
      if (!(await authorize())) return '已取消配对；未提交打印任务'
      const printers = await client.printers.list()
      if (!printers.length)
        throw new Error('未找到打印机，请在 Desktop 中检查打印机管理')
      const choices = printers.map(
        (printer, index) => `${index + 1}. ${printer.displayName}`,
      )
      const defaultIndex = printers.findIndex((printer) => printer.isDefault)
      const choice = window.prompt(
        `请选择打印机编号：\n${choices.join('\n')}`,
        String(defaultIndex < 0 ? 1 : defaultIndex + 1),
      )
      if (choice === null) return '未提交打印任务'
      const printer = printers[Number(choice) - 1]
      if (!printer) throw new Error('请输入列表中的打印机编号')
      signal.throwIfAborted()

      const job = await client.print({
        document,
        input,
        printerId: printer.id,
        options: { mode },
      })
      report(
        `任务 ${job.sequence} 已进入客户端队列${mode === 'preview' ? '，请在 Desktop 窗口确认' : ''}`,
      )
      try {
        const result = await client.jobs.wait(job.id, { signal })
        return `任务 ${result.sequence}：${result.status}${result.error ? ` · ${result.error}` : ''}`
      } catch {
        return `未能获取任务 ${job.sequence} 的结果，请在 Desktop 核对，勿直接重打`
      }
    },
    dispose: () => client.dispose(),
  }
}
