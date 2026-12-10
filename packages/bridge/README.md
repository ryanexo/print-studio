# Print Bridge

网页与 Print Studio 桌面客户端之间的打印桥接工具包，提供浏览器打印 SDK、跨端打印与配对契约、宿主注册接口以及 Print Studio 设计器插件。

通过本包，网页应用可以直接向本机桌面客户端提交 HTML、PDF 或 Print Studio 模板打印任务，选择系统打印机、控制静默/预览模式并追踪任务状态。

[桌面打印桥接指南](https://print-studio-docs.github.io/output/desktop-bridge) · [桌面桥接 API](https://print-studio-docs.github.io/api/bridge)

---

## 核心特性

- **多种打印内容**：支持 HTML 字符串、PDF（`Blob` / `ArrayBuffer` / `Uint8Array`）与 Print Studio 模板文档（由桌面端渲染）。
- **精细打印控制**：支持枚举本机打印机、预览/静默模式、纸张规格、方向、双面、灰度、页码区间与奇偶页、自定义缩放及多份打印。
- **完整的连接与授权机制**：内置 5 态连接状态机、6 位配对码授权、按来源/地址/账号隔离的凭据持久化、自动重连与无副作用探测（`test()`）。
- **任务追踪与幂等恢复**：支持任务查询、筛选、取消、可中止终态轮询（`jobs.wait()`）；自动生成幂等键并在提交失败时附带 `error.idempotencyKey`。
- **Print Studio 集成**：可选子入口 `@printstack/bridge/studio` 为设计器和无界面打印器注册 `'desktop'` 打印目标，并附带完整 TypeScript 类型增强。
- **双端共享契约**：根入口同时导出 `printClientContract`、`pairingContract` 与 `registerPrintClient`，保证客户端与桌面宿主使用同一套参数校验与编解码规则。

## 快速开始

### 前置准备

在运行网页的电脑上启动 **Print Studio 桌面客户端**（默认监听 `ws://127.0.0.1:17890/v1`）。首次发起配对时按桌面提示确认授权；若桌面启用了配对码模式，在桌面「网页配对」中生成一次性 6 位配对码。

### 安装

```bash
npm install @printstack/bridge
# 或
pnpm add @printstack/bridge
```

npm 入口仅支持 ESM。

### 最小可运行示例

```ts
import { createPrintClient, PrintClientError } from '@printstack/bridge'

// 应用应复用同一个客户端实例，页面卸载时调用 client.dispose()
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

// 用户点击打印按钮并同意在需要时授权
if ((await client.connect()) !== 'ready') await authorizeDesktop()
const job = await client.printHTML('<h1>订单 #1001</h1>')
const result = await client.jobs.wait(job.id)
console.log('终态:', result.status, result.error)
```

> 提交成功表示任务已进入桌面队列；终态 `submitted` 表示系统打印队列已接收。等待超时或中止只会停止轮询，不会取消桌面任务。

### 无构建工具直接使用浏览器产物

部署包内的 `dist/browser/bridge.es.js` 或 `dist/browser/bridge.iife.js` 即可在普通网页中使用：

```html
<script src="./dist/browser/bridge.iife.js"></script>
<script>
  const client = window.PrintBridge.createPrintClient({ account: '订单工作台' })
  client.printHTML('<h1>测试打印</h1>').then((job) => console.log(job.id))
</script>
```

## 常见场景

以下示例假设已创建并复用同一个 `client` 实例（不再使用时调用 `client.dispose()`）。

### 1. 打印 HTML 与 PDF

```ts
const htmlJob = await client.printHTML('<h1>发货单</h1>', {
  copies: 2,
  options: { paperName: 'A4', orientation: 'portrait' },
})

const response = await fetch('/invoice.pdf')
if (!response.ok) throw new Error('PDF 下载失败')

const pdfJob = await client.printPDF(await response.blob(), {
  options: { mode: 'silent', scaling: { mode: 'fit' } },
})
```

`printHTML` 接收 HTML 字符串，`printPDF` 接收 `Blob`、`ArrayBuffer` 或 `Uint8Array`；也可以使用统一入口 `client.print({ html, ... })` / `client.print({ pdf, ... })`。

### 2. 选择打印机与页面筛选

```ts
const printers = await client.printers.list()
const printer = printers.find((item) => item.isDefault)
if (!printer) throw new Error('请选择打印机')

const job = await client.printPDF(pdfBlob, {
  printerId: printer.id,
  copies: 2,
  options: {
    mode: 'silent',
    paperName: 'A4',
    duplex: 'long-edge',
    pageRanges: [{ from: 1, to: 5 }],
    pageParity: 'odd',
  },
})
```

- 省略 `printerId` 时，桌面端使用唯一默认打印机；无法唯一确定时由桌面弹出选择。
- 页码从 `1` 开始，上例会选中原始文档的第 `1, 3, 5` 页；页码区间和奇偶筛选结果必须落在文档实际页数范围内。
- 桌面客户端默认限制单任务 2000 页，可在客户端打印设置中调整；先检查原始或排版后的总页数，再应用页码筛选。
- 纸型、双面、灰度等能力的实际生效情况取决于目标打印机驱动。

### 3. 打印 Print Studio 模板

```ts
import type { PrintDocument } from '@printstack/bridge'

// template 为由 Print Studio 创建或保存的模板 JSON 对象
const job = await client.print({
  document: template as PrintDocument,
  input: { orderNo: '1001', customer: '示例客户' },
  options: { mode: 'preview' },
})
```

- 模板由桌面客户端负责渲染。协议要求 `document.pages` 至少包含一个页面对象。
- `document`、`html` 和 `pdf` 必须且只能提供一种；使用 `document` 时必须提供 `input`（无业务数据时传 `{}`）。

### 4. 查询、等待与取消任务

```ts
const job = await client.printHTML('<p>测试</p>')

const current = await client.jobs.get(job.id)
const queuedJobs = await client.jobs.list({ status: 'queued', limit: 20 })

const controller = new AbortController()
const finalJob = await client.jobs.wait(job.id, {
  intervalMs: 500,
  timeoutMs: 60_000,
  signal: controller.signal,
})

// 如需主动取消桌面任务：
// const canceled = await client.jobs.cancel(job.id)
```

`jobs.wait()` 在任务进入终态（`submitted`、`canceled`、`failed` 或 `unknown`）时返回；`jobs.list()` 返回当前授权主体的任务。

### 5. 监听连接状态与无副作用探测

```ts
const offState = client.on('state.changed', (state) => {
  console.log('连接状态:', state)
})
console.log('当前状态:', client.state)

// 使用独立临时连接检测桌面端是否可达且协议版本兼容（不认证、不改变正式会话状态）
const probeController = new AbortController()
await client.test({
  timeoutMs: 3000,
  signal: probeController.signal,
})

offState()
```

`test()` 成功仅表示探测时刻协议与 `print` v1 扩展兼容，不代表当前已授权或能够出纸；连接失败、超时、取消和扩展不兼容分别抛出 `CONNECT_FAILED`、`REQUEST_TIMEOUT`、`REQUEST_CANCELLED` 和 `PROTOCOL_MISMATCH`。

需要先展示配对界面时，可在认证前读取 Desktop 的公开字段：

```ts
const { pairingMode } = await client.getDesktopInfo(['pairingMode'])
```

`approval` 表示用户发起 `client.pair()` 后在桌面确认；`code` 表示先输入六位配对码并调用 `client.pair(code)`，随后仍需在桌面确认。优先复用已就绪的正式连接（包括等待授权的连接）；没有就绪连接时才打开并释放临时连接。复用时查询失败不会另建连接重试，取消查询不会关闭正式连接。查询不会触发配对。旧宿主未提供查询能力时返回 `METHOD_NOT_FOUND`；未开放的字段会省略，可回退到处理 `PAIRING_CODE_REQUIRED` 的配对流程。

### 6. 幂等键与提交异常恢复

调用 `print` / `printHTML` / `printPDF` 时，SDK 默认生成 32 位十六进制 `idempotencyKey`。若因超时、断线或内部错误导致结果未知，桌面端可能已经接收该任务：**仅在确认同一授权主体仍有效且业务允许重试时**，才使用 `error.idempotencyKey` 以**完全相同的内容和参数**重试，不要更换新键重发同一次打印。

```ts
import { PrintClientError } from '@printstack/bridge'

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
    console.error('提交结果未知，请先确认授权主体与桌面任务记录', error)
  } else {
    throw error
  }
}

// 确认同一授权主体仍有效并由业务决定恢复提交后：
// if (retryKey) {
//   await client.printHTML(html, { ...submitOptions, idempotencyKey: retryKey })
// }
```

- 同一授权主体下：同键同请求返回原任务；同键不同内容/参数返回 `IDEMPOTENCY_CONFLICT`。
- 重新配对会产生新的授权主体，旧幂等键无法跨主体去重；SDK 不公开授权主体 ID，`account` 相同或状态为 `ready` 也不能证明主体一致。
- 更多错误处理规范见 [Bridge 错误处理与幂等恢复](https://print-studio-docs.github.io/output/desktop-bridge#错误处理与幂等恢复)。

### 7. 通过已配对网页交付离线升级

部署方提供签名清单（`.exe.update.json`）和 Windows x64 NSIS 完整安装包后，网页可以从自身部署加载文件，或使用管理员导入的 `File`：

```ts
const controller = new AbortController()
const result = await client.updates.upload(offer, installerFile, {
  onProgress: (received, total) => console.log(received, total),
  signal: controller.signal,
})
```

如需在下载安装包前确认是否可升级，先调用 `await client.updates.check(offer, { signal })`。它返回 `{ version, available }`：`version` 是已连接客户端用于升级比较的版本，`available` 表示签名清单的目标版本较新。检查不会弹出接收确认或上传安装包；旧宿主仅支持上传、不支持检查时返回 `METHOD_NOT_FOUND`，仍可由 `upload` 交给桌面端比较版本。

`offer` 是清单文件解析出的 `{ manifest, signature }` 对象，`installerFile` 是 `Blob` 或 `File`。`ready` 表示 Desktop 已验证内容，用户仍须在 Desktop 弹出的确认框中同意安装。`current` 表示目标版本不比本机新，`declined` 表示未在 Desktop 获得接收批准，`incompatible` 表示已协商端点无法接收该次提议。旧版或未启用升级的 Desktop 返回 `METHOD_NOT_FOUND`；断线后应重新发起上传，不会断点续传。

## Print Studio 集成

使用 `@printstack/bridge/studio` 需要同时安装 `@printstack/print-studio`（`^1.2.0`、`^2.0.0` 或 `^3.0.0`），可将桌面打印接入设计器或无界面打印器：

```ts
import { createDesigner } from '@printstack/print-studio'
import { createPrintPlugin } from '@printstack/bridge/studio'
import { client } from './print-client'

const studio = createDesigner()
await studio.plugins.use(
  createPrintPlugin({
    client,
    defaultTarget: 'desktop', // 可选：将桌面设为默认目标；否则省略 target 时走浏览器打印
  }),
)

// 用户主动申请授权（配对码模式需传入六位码）
await client.pair()
const job = await studio.print(
  { orderNo: '1001' },
  {
    target: 'desktop',
    options: { mode: 'silent' },
  },
)
console.log(job.id)
```

- 导入 `@printstack/bridge/studio` 会扩充 `@printstack/print-studio` 的 `PrintTargetTypes`，提供 `desktop` 的选项和结果类型；安装插件才会注册该目标。显式 `target` 优先于默认目标。
- 卸载插件仅注销 `'desktop'` 打印目标，不会关闭或释放传入的共享 `client`。
- 无界面打印器可使用 `createPrintTarget({ client, defaultTarget })` 注册桌面打印目标。

## API 与配置说明

### `createPrintClient(options?: PrintClientOptions)`

| 配置项 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `account` | `string` | `'Web Print'` | 授权账号名（1–128 字符，非纯空白，不含控制字符），参与凭据存储键计算 |
| `url` | `string` | `'ws://127.0.0.1:17890/v1'` | 桌面客户端 WebSocket 地址 |
| `storage` | `Pick<Storage, 'getItem' \| 'setItem' \| 'removeItem'> \| null` | `localStorage` | 自定义凭据存储；传 `null` 或 `localStorage` 不可用时仅在实例内存保存 |
| `open` | `TransportOpener` | 内置 WebSocket 打开器 | 自定义协议传输连接器；须为每次打开传输提供独立 `TextTransport`（需实现 `bufferedBytes()`） |
| `maxSendBufferBytes` | `number` | `10485760`（10 MiB） | 每连接本地发送缓冲上限，超限时由协议运行时关闭连接 |
| `timers` | `Timers` | 内置时钟 | 可注入时钟，便于测试控制超时与重连 |

### `PrintClient` 方法与属性

| 成员 | 签名 / 类型 | 说明 |
| --- | --- | --- |
| `capabilities` | 只读能力快照 | `print`（提交任务）、`updateCheck`（查询升级）、`updateUpload`（完整上传流程）；按当前会话协商，未就绪时均为 `false`，不表示已授权 |
| `state` | `PrintClientState` | `'disconnected' \| 'connecting' \| 'authorization-required' \| 'ready' \| 'reconnecting'` |
| `connect` | `(): Promise<'ready' \| 'authorization-required'>` | 建立正式连接，仅尝试已有凭据；连接或协议失败时抛错 |
| `test` | `(options?: { signal?: AbortSignal; timeoutMs?: number }): Promise<void>` | 独立临时连接探测协议与 `print` v1 扩展兼容性，默认超时 `10000` ms |
| `getDesktopInfo` | `(keys, options?) => Promise<Partial<DesktopInfo>>` | 认证前批量读取指定的公开字段，返回类型按请求的键收窄；支持 `signal` 与 `timeoutMs` |
| `pair` | `(code?: string): Promise<void>` | 显式发起授权；可提供六位配对码（超时 `120000` ms）；已就绪直接返回 |
| `on` | `(event, listener): () => void` | 订阅 `'state.changed'`；不等待且异常隔离，返回注销函数 |
| `disconnect` | `(): void` | 断开当前会话并中止尚在编码中的提交；后续调用仍可重新连接 |
| `dispose` | `(): void` | 断开并永久释放实例，清空监听；释放后不可再用 |
| `print` | `(input: PrintInput): Promise<PrintJob>` | 提交模板、HTML 或 PDF 任务（提交请求超时 `120000` ms） |
| `printHTML` | `(html: string, options?: SubmitOptions): Promise<PrintJob>` | 提交 HTML 任务 |
| `printPDF` | `(pdf: Blob \| ArrayBuffer \| Uint8Array, options?: SubmitOptions): Promise<PrintJob>` | 提交 PDF 任务 |
| `printers.list` | `(): Promise<Printer[]>` | 获取本机可用打印机列表（包含 `id`、`displayName`、`description`、`isDefault`、`options?`） |
| `jobs.get` | `(id: string): Promise<PrintJob>` | 获取任务最新快照 |
| `jobs.list` | `(options?: { status?: JobStatus; limit?: number }): Promise<PrintJob[]>` | 按状态与数量筛选当前主体任务（`limit` 为 `1..1000` 整数） |
| `jobs.cancel` | `(id: string): Promise<PrintJob>` | 请求取消任务并返回快照 |
| `jobs.wait` | `(id: string, options?: { intervalMs?: number; timeoutMs?: number; signal?: AbortSignal }): Promise<PrintJob>` | 轮询任务至终态；默认间隔 `500` ms、超时 `60000` ms |

### `SubmitOptions` 与 `PrintSettings`

**`SubmitOptions`**（适用于 `print`、`printHTML`、`printPDF`）：

| 字段 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `signal` | `AbortSignal` | `undefined` | 发送前中止不会提交；发送后中止等待不保证撤回任务，保留幂等键核查结果 |
| `copies` | `number` | `1` | 打印份数（正整数；宿主默认上限 `DEFAULT_PRINT_LIMITS.maxCopies = 100`） |
| `printerId` | `string` | `undefined` | `printers.list()` 返回的设备 `id`；省略时由桌面决定 |
| `idempotencyKey` | `string` | 自动生成 | 1–128 字符幂等键 |
| `options` | `PrintSettings` | `undefined` | 可选打印参数，见下表 |

**`PrintSettings`**（所有字段均可省略）：

| 字段 | 类型 / 可选值 | 说明 |
| --- | --- | --- |
| `mode` | `'preview' \| 'silent'` | 默认预览并等待确认；`'silent'` 静默提交 |
| `paperName` | `'A0'`–`'A6'`、`'Legal'`、`'Letter'`、`'Tabloid'` | 标准纸张名称 |
| `orientation` | `'portrait' \| 'landscape'` | 省略时沿用源页面方向 |
| `duplex` | `'none' \| 'long-edge' \| 'short-edge'` | 单面、长边翻转或短边翻转 |
| `grayscale` | `boolean` | 是否灰度打印 |
| `pageRanges` | `{ from: number; to: number }[]` | 从 1 开始的闭区间数组；提供时不能为空，校验时会自动排序并合并重叠/相邻区间 |
| `pageParity` | `'all' \| 'odd' \| 'even'` | 按原始页码筛选奇偶页 |
| `scaling` | `{ mode: 'actual' \| 'fit' \| 'shrink' } \| { mode: 'custom'; percent: number }` | 省略时按实际大小；`custom.percent` 为 `10..200` 整数 |

> **消息大小限制**：默认协议单消息上限为 `5 MiB`（`5,242,880` 字节），提交参数预算 `MAX_SUBMIT_BYTES = 5,241,856` 字节；HTML 与 PDF 经 Base64 编码后计入请求体积，原始数据前置上限 `MAX_DIRECT_BYTES = 3,931,392` 字节，超限抛出 `MESSAGE_TOO_LARGE`。

### `PrintJob` 与 `JobStatus`

`PrintJob` 包含 `id`、`status`、`printerName`、`sequence`、`source`、`createdAt`、`updatedAt`、`warnings` 与可选的 `error`（时间均为 Unix 毫秒时间戳）。

| 状态 (`JobStatus`) | 是否终态 | 含义                                     |
| ------------------ | -------- | ---------------------------------------- |
| `queued`           | 否       | 已入队，等待处理                         |
| `rendering`        | 否       | 桌面端正在渲染                           |
| `previewing`       | 否       | 等待用户预览确认                         |
| `submitting`       | 否       | 正在提交给系统打印队列                   |
| `submitted`        | **是**   | 系统打印队列已接收                       |
| `canceled`         | **是**   | 提交前或由系统取消                       |
| `failed`           | **是**   | 处理失败（可查看 `error` 与 `warnings`） |
| `unknown`          | **是**   | 无法确认最终提交结果                     |

### `PrintClientError` 与错误码

网页客户端所有同步与异步公开 API 的失败均归一化为 `PrintClientError`，应根据 `error.code` 控制业务分支，而非依赖 `error.message`。完整 26 个错误码由类型 `PrintClientErrorCode` 与常量 `PRINT_CLIENT_ERROR_CODES` 导出：

- **连接与协议**：`CONNECT_FAILED`、`CLOSED`、`NOT_CONNECTED`、`PROTOCOL_MISMATCH`、`HANDSHAKE_REQUIRED`、`REQUEST_TIMEOUT`、`REQUEST_CANCELLED`、`CLIENT_OVERLOADED`、`SERVER_BUSY`、`MESSAGE_TOO_LARGE`
- **认证与配对**：`AUTHENTICATION_REQUIRED`、`AUTHENTICATION_FAILED`、`ALREADY_AUTHENTICATED`、`PAIRING_CODE_REQUIRED`、`PAIRING_INVALID`、`PAIRING_IN_PROGRESS`
- **打印与任务**：`INVALID_PARAMS`、`INVALID_REQUEST`、`METHOD_NOT_FOUND`、`IDEMPOTENCY_CONFLICT`、`PRINTER_UNAVAILABLE`、`PRINTER_SELECTION_CANCELLED`、`QUEUE_FULL`、`JOB_NOT_FOUND`、`JOB_NOT_CANCELLABLE`、`INTERNAL_ERROR`

协议错误可读取 `error.protocolCode`（含未知扩展码）以及协议提供的 `retryable`、`retryAfterMs`；这些提示不改变打印幂等要求。原始错误保存在 `error.cause`；`on()` 监听器自身抛出的异常仅输出到控制台，不会导致客户端方法失败。

## 进阶说明

### 连接、配对与自动重连语义

- **凭据持久化**：默认按网页来源（`localStorage` 隔离）、`url` 与 `account` 存储令牌；`storage: null` 或存储不可用时退回实例内存。认证返回 `AUTHENTICATION_FAILED` 时仅清理本次被拒绝的凭据；该实例不会在重连时改用其他实例写入的令牌，而是进入 `'authorization-required'`。
- **配对串行与并发**：同一实例上的配对请求串行执行。同参数（包括不传码）并发调用 `pair(code?)` 会复用同一请求；不同参数并发调用时后者返回 `PAIRING_IN_PROGRESS`。
- **自动重连边界**：退避期间，业务调用等待下一次尝试；显式 `connect()` 可以立即重试。自动重连只复用已有凭据恢复会话，不发起配对，也不重发业务请求。无有效凭据时保持 `'authorization-required'`。
- **业务调用**：按需建连，但无有效凭据时返回 `AUTHENTICATION_REQUIRED`。旧版依赖 `connect()` 或业务调用自动申请授权的页面，应改为由用户显式调用 `pair()`。

### 宿主端契约与服务注册

桌面宿主基于 `@printstack/protocol` 的 `Server` 使用 `registerPrintClient()` 一次性注册 `pairing` v1（`pairing.pair`，`access: 'negotiated'`）与 `print` v1（`print.printers.list`、`print.jobs.submit/get/list/cancel`，`access: 'authenticated'`）两套扩展：

```ts
import { Server } from '@printstack/protocol'
import {
  registerPrintClient,
  type PrintClientHandlers,
} from '@printstack/bridge'

const server = new Server({
  authenticate: async (credentials) => verifyToken(credentials),
})

const handlers: PrintClientHandlers = {
  'pairing.pair': async ({ account, code }) => issueToken(account, code),
  'print.printers.list': async () => listSystemPrinters(),
  'print.jobs.submit': async (submission, ctx) => enqueueJob(submission, ctx),
  'print.jobs.get': async ({ id }, ctx) => getJob(id, ctx),
  'print.jobs.list': async (query, ctx) => listJobs(query, ctx),
  'print.jobs.cancel': async ({ id }, ctx) => cancelJob(id, ctx),
}

registerPrintClient(server, handlers)
```

正式会话须协商到至少一个打印或升级方法，否则断开并停止自动重连；仅提供升级的宿主不必注册打印扩展。`test()` 仍专门探测打印扩展。

可另用 `registerDesktopInfo(server, { pairingMode: () => mode })` 注册 `desktop-info.get`。同一 RPC 可按键读取多个字段，每次最多 32 个；新增字段只需为共享契约增加值校验器，并由宿主显式注册读取器，无需增加 RPC。
