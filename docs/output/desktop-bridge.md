# 桌面打印桥接

浏览器出于安全沙箱限制，无法直接访问本机打印机列表、跳过系统打印对话框或追踪队列状态。`@printstack/bridge` 提供网页打印客户端 SDK、跨端打印契约与 Print Studio 插件，使业务网页通过本地 WebSocket 服务（默认 `ws://127.0.0.1:17890/v1`）连接 Print Studio 桌面客户端，完成授权配对、静默直打、预览确认与任务状态追踪。

## 下载桌面客户端

在操作员本机安装 Print Studio 桌面客户端： [下载客户端安装包](https://github.com/ryanexo/print-studio/releases)。

## 适用场景

- 仓储、物流、门店收银等需要选择本机物理打印机并静默直打面单、标签与单据的业务网页。
- 在嵌入式 Print Studio 设计器或纯输出打印器中增加 `'desktop'` 打印目标。
- 仅在浏览器内预览或导出 PDF 时无需本包，直接使用 [纯输出运行时](./headless-printer)；如需自建非桌面打印宿主或扩展自定义 RPC，见 [自定义通信协议](./protocol)。

## 前置条件与安装

使用前需在操作员本机运行 Print Studio 桌面客户端并配置可用打印机；首次配对需在桌面端确认网页来源授权（启用配对码模式时需在桌面「网页配对」生成六位一次性配对码）。

::: code-group

```bash [pnpm]
pnpm add @printstack/bridge
```

```bash [npm]
npm install @printstack/bridge
```

```bash [yarn]
yarn add @printstack/bridge
```

:::

- Bridge 2 的 npm 入口仅支持 ESM；`@printstack/protocol` 作为依赖自动安装，通常无需直接引用。
- 使用 Studio 插件子入口 `@printstack/bridge/studio` 时需同时安装 `@printstack/print-studio`（`^1.2.0` 或 `^2.0.0`）。
- 无构建工具场景可直接部署包内 `dist/browser/bridge.es.js` 或 `dist/browser/bridge.iife.js`（全局变量 `window.PrintBridge`，已内置 Protocol 运行时与 Studio 插件入口）。

## 完整接入示例

建议复用一个 `client`。页面初始化只调用 `connect()`；返回 `authorization-required` 时显示授权入口，不自动配对。下例在用户明确发起打印（并同意在必要时授权）后执行。

```ts
// print-client.ts
import { createPrintClient, PrintClientError } from '@printstack/bridge'
import type { PrintJob } from '@printstack/bridge'

export const client = createPrintClient({
  account: '订单工作台',
})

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

export async function printOrderHtml(
  html: string,
): Promise<PrintJob | undefined> {
  try {
    if ((await client.connect()) !== 'ready') await authorizeDesktop()
    const job = await client.printHTML(html, {
      copies: 1,
      options: { mode: 'preview', paperName: 'A4', orientation: 'portrait' },
    })
    console.log('已入队，任务号：', job.id)
    return job
  } catch (error) {
    if (
      error instanceof PrintClientError &&
      error.code === 'REQUEST_CANCELLED'
    ) {
      return undefined
    }
    throw error
  }
}
```

- 在按钮提交期间禁用按钮防重复点击；应用或页面退出时调用 `client.dispose()`。
- 需要在认证前决定显示哪种配对界面时，调用 `const { pairingMode } = await client.getDesktopInfo(['pairingMode'])`。`approval` 显示确认授权入口（用户点击后调用 `client.pair()`）；`code` 先显示六位配对码输入框，提交后调用 `client.pair(code)`，然后在桌面确认。已有可用会话时直接复用，尚未就绪时才使用临时连接；查询不会弹出授权框。查询失败或未返回该字段时，可以继续使用原有授权流程处理 `PAIRING_CODE_REQUIRED`，不要默认视为 `approval`。
- 需要仅探测桌面服务是否可达和契约版本是否兼容（不触发授权弹窗、不改变正式连接状态）时，调用 `await client.test({ timeoutMs: 10000 })`。

## 连接、授权与状态事件

- **`client.on(event, listener)`**：监听 `'state.changed'`（负载 `PrintClientState`），同步通知，返回注销函数。初始状态请从 `client.state` 读取。
- **业务调用**：打印、任务查询等操作可按需建立连接，无有效凭据时返回 `AUTHENTICATION_REQUIRED`，不发起配对。
- **凭据存储与自动重连**：授权凭据按「网页来源 + 服务地址 + 账号」存入 `localStorage`（传入 `storage: null` 时仅存内存）。自动重连只使用已有凭据，不弹窗也不重发业务打印请求。

## 提交打印与追踪任务状态

提交选项可传 `signal`。发送之前中止不会创建任务；发送之后中止只表示停止等待，不等同于调用 `jobs.cancel()`。

`client.print()` 支持提交 **Print Studio 模板（`document` + `input`）**、**HTML 字符串** 或 **PDF（`Blob` / `ArrayBuffer` / `Uint8Array`）** 三者之一；`printHTML()` 与 `printPDF()` 是对应便捷方法。

```ts
import { client } from './print-client'
import type { PrintDocument } from '@printstack/print-studio'

export async function submitAndTrackTemplate(
  template: PrintDocument,
  input: Record<string, unknown>,
): Promise<void> {
  const printers = await client.printers.list()
  const defaultPrinter = printers.find((item) => item.isDefault)

  const job = await client.print({
    document: template,
    input,
    printerId: defaultPrinter?.id,
    copies: 2,
    options: {
      mode: 'silent',
      paperName: 'A4',
      orientation: 'portrait',
      scaling: { mode: 'fit' },
    },
  })

  const controller = new AbortController()
  const finalJob = await client.jobs.wait(job.id, {
    intervalMs: 500,
    timeoutMs: 60_000,
    signal: controller.signal,
  })
  console.log('任务终态：', finalJob.status, finalJob.warnings)
}
```

- `jobs.wait()` 轮询直至终态（`'submitted'`、`'canceled'`、`'failed'`、`'unknown'`）。中止 `signal` 或超时**只停止等待，不会取消桌面任务**；取消任务需显式调用 `client.jobs.cancel(job.id)`（仅提交系统队列前可取消）。
- `'submitted'` 表示操作系统打印队列已接收，不代表物理设备已出纸；状态为 `'unknown'` 时需核对系统队列后再决定是否重打。
- 桌面客户端的单任务页数上限默认 **2000 页**，可在「设置 → 打印设置」调整。超限检查先于页码筛选。原始模板超限时提交返回 `INVALID_PARAMS`；渲染后超限时任务转为 `failed`，在 `job.error` 中报告页数和上限。
- 协议单条消息默认上限 **5 MiB**，可在提交前使用导出的 `MAX_SUBMIT_BYTES` / `MAX_DIRECT_BYTES` 预检。

## 错误处理与幂等恢复

Bridge 客户端同步与异步错误统一为 `PrintClientError`，请按 `error.code` 控制流程（完整 26 个错误码表见 [桌面桥接 API](/api/bridge#错误码参考)）：

| 阶段 | 典型错误码 | 处理建议 |
| --- | --- | --- |
| 授权前 | `PAIRING_CODE_REQUIRED` / `PAIRING_INVALID` | 引导用户输入最新六位配对码并调用 `client.pair(code)` |
| 提交中 | `REQUEST_CANCELLED` / `CLOSED` / `REQUEST_TIMEOUT` / `INTERNAL_ERROR` | 桌面可能已接收；保存 `error.idempotencyKey`、原始内容和参数，核查授权主体与任务状态后再决定恢复 |
| 等待中 | `REQUEST_TIMEOUT` / `REQUEST_CANCELLED` | 保留 `job.id`，不要重新提交；恢复连接后继续 `jobs.get()` 或 `jobs.wait()` |

```ts
import { PrintClientError } from '@printstack/bridge'
import { client } from './print-client'

const html = '<h1>订单 #1001</h1>'
const submitOptions = { copies: 1 }
let retryKey: string | undefined

try {
  await client.printHTML(html, submitOptions)
} catch (error) {
  if (
    error instanceof PrintClientError &&
    (error.code === 'CLOSED' ||
      error.code === 'INTERNAL_ERROR' ||
      error.code === 'REQUEST_TIMEOUT') &&
    error.idempotencyKey
  ) {
    retryKey = error.idempotencyKey
    console.warn('提交结果未知，记录幂等键以便确认后恢复：', retryKey)
  } else {
    throw error
  }
}
```

::: warning 幂等恢复边界
仅当确认**仍处于同一授权主体**且业务允许重试时，才使用保存的 `retryKey` 与**完全相同**的内容和参数重新提交（同键同请求返回原任务，同键不同请求返回 `IDEMPOTENCY_CONFLICT`）。若期间重新配对创建了新授权主体，新旧主体不共享幂等记录，必须先在桌面端确认任务是否已入队。
:::

## 离线软件升级

部署方将签名清单和完整安装包提供给网页。网页可先通过已配对的客户端调用 `client.updates.check(offer)` 取得客户端版本并判断是否需要下载。调用 `client.updates.upload(offer, installerFile)`，在 Desktop 用户确认后传输安装包。网页取得 `ready` 后，可引导用户在 Desktop 弹出的确认框中安装；若选择稍后，可点击标题栏的「更新待安装」重新打开。网页不负责退出或重启 Desktop。支持已预置部署方公钥的 Windows x64 NSIS 安装版。详见[离线软件升级 API](/api/bridge#离线软件升级)。

## 与 Print Studio 集成

使用 `@printstack/bridge/studio`（支持 Print Studio `^1.2.0`、`^2.0.0` 或 `^3.0.0`）为设计器或纯输出打印器注册 `'desktop'` 目标，同时自动注入 TypeScript 的 `PrintTargetTypes` 类型提示：

```ts
import { createDesigner } from '@printstack/print-studio'
import { createPrintPlugin } from '@printstack/bridge/studio'
import { client } from './print-client'

const studio = createDesigner({ storage: false })

try {
  await studio.plugins.use(
    createPrintPlugin({
      client,
      // 可选：设为 'desktop' 后省略 target 默认走桌面打印
      defaultTarget: 'desktop',
    }),
  )
  // 用户主动申请授权；配对码模式需传入六位码
  await client.pair()

  const job = await studio.print(
    { orderNo: 'SO-2026-001' },
    { target: 'desktop', options: { mode: 'silent' } },
  )
  const finalJob = await client.jobs.wait(job.id)
  console.log('桌面打印结果：', finalJob.status)
} finally {
  studio.dispose()
}
```

- 无界面场景改用 `createPrintTarget({ client })` 注册给 `createPrinter({ printTargets })`。
- 卸载插件会自动注销 `'desktop'` 目标，但不会销毁共享的 `client`（仍由调用方调用 `client.dispose()`）。
- 完整选项、方法签名、打印参数、宿主注册 `registerPrintClient()` 与错误码详见 [桌面桥接 API](/api/bridge)。
