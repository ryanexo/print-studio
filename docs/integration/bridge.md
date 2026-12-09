# 连接本地打印服务

当业务网页需要列出本机打印机、提交桌面预览或静默打印任务时，安装 Bridge。只做浏览器打印的页面不需要它。

```bash
pnpm add @printstack/bridge
```

## 最小接入：创建客户端并提交任务

创建一个可复用的 `client`。页面初始化可以调用 `connect()` 静默恢复授权；若返回 `authorization-required`，在用户同意后调用 `pair()`，并按 Desktop 提示完成确认。

```ts
// print-client.ts
import { createPrintClient, PrintClientError } from '@printstack/bridge'
import type { PrintDocument } from '@printstack/print-studio'

export const client = createPrintClient({ account: '订单工作台' })

// 仅由用户的授权操作调用；页面初始化时只调用 client.connect()。
async function authorizeDesktop() {
  try {
    await client.pair()
  } catch (error) {
    if (
      !(error instanceof PrintClientError) ||
      error.code !== 'PAIRING_CODE_REQUIRED'
    ) {
      throw error
    }
    const code = window.prompt('请输入桌面客户端生成的六位配对码')
    if (code === null) {
      throw new PrintClientError('REQUEST_CANCELLED', '用户取消了配对')
    }
    await client.pair(code.trim())
  }
}

export async function printOrder(
  template: PrintDocument,
  input: Record<string, unknown>,
): Promise<string> {
  if ((await client.connect()) !== 'ready') await authorizeDesktop()
  const printers = await client.printers.list()
  const printer = printers.find((item) => item.isDefault) ?? printers[0]
  if (!printer) throw new Error('Desktop 未发现可用打印机')

  // mode: 'preview' 由操作员在 Desktop 确认后出纸；'silent' 跳过确认
  const job = await client.print({
    document: template,
    input,
    printerId: printer.id,
    copies: 1,
    options: { mode: 'silent', paperName: 'A4', orientation: 'portrait' },
  })
  return job.id
}
```

```ts
// 用户点击打印按钮并同意在需要时授权
import { client } from './print-client'
import template from './template.json'

const input = { order: { number: 'SO-2026-001' }, rows: [] }
const jobId = await printOrder(template, input)
// 等待任务终态（'submitted' 仅表示系统队列已接收）
const finalJob = await client.jobs.wait(jobId, { timeoutMs: 60_000 })
console.log('任务终态：', finalJob.status)
```

提交期间禁用按钮防重复点击；应用退出时调用 `client.dispose()`。

## 接到订单打印按钮

[框架教程](./frameworks)中的 `desktop-printing.ts` 是可直接使用的实现。它和生产工作台一样，把已保存的模板、完整订单和全部明细交给客户端，不必给设计器安装额外的打印目标。

1. 用户点击客户端打印，网页连接同一台电脑上的 Desktop。首次配对时，按客户端窗口提示确认网页来源；仅在开启配对码时输入六位码。教程代码会在 Desktop 明确要求配对码时才询问。
2. 授权成功后获取打印机列表，让操作员选择要使用的打印机。
3. 提交任务后显示任务编号。预览模式还要在客户端确认；静默模式跳过该确认，直接进入打印流程。

Bridge 默认连接 `ws://127.0.0.1:17890/v1`。如果客户端改了监听地址，应同时修改网页的连接配置。下一步[安装并配置 Desktop](./desktop)。错误恢复、幂等键、与设计器/打印器的 `'desktop'` 打印目标集成等完整说明见[桌面打印桥接](/output/desktop-bridge)；客户端选项、错误码和任务查询接口见 [Bridge API](/api/bridge)。
