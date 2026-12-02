# @printstack/bridge

网页与桌面打印桥接包，提供浏览器 SDK、跨端打印契约、宿主注册和 Print Studio 集成。网页可提交 HTML、PDF 或模板打印任务并查询状态；桌面客户端负责授权、渲染和提交系统打印队列。

## 安装与准备

```bash
npm install @printstack/bridge
```

根入口和 `/studio` 均提供 ESM 和 CommonJS。`@printstack/bridge` 和 `@printstack/protocol` 是分别发布的 npm 包。协议包是客户端的依赖，安装客户端时由包管理器自动安装；一般使用打印 SDK 无需直接引入协议包。使用 Studio 插件时还需安装 `@printstack/print-studio`。

不使用构建工具时，可部署包中的 `dist/browser/bridge.es.js` 或 `dist/browser/bridge.iife.js`。浏览器产物包含 Protocol 运行时，并同时提供根入口和 Studio 插件 API；IIFE 通过 `window.PrintBridge` 访问。

在运行网页的电脑上启动 Print Studio 桌面客户端。默认连接地址为 `ws://127.0.0.1:17890/v1`；首次连接时按照桌面提示授权。桌面启用配对码模式时，先在桌面「网页配对」生成一次性配对码，参见[连接与配对](#连接与配对)。

## 快速开始：连接后打印

```ts
import { createPrintClient, PrintClientError } from '@printstack/bridge'

const client = createPrintClient({ account: '订单工作台' })

client.use('authorization.required', async () => {
  const code = window.prompt('请输入桌面客户端生成的六位配对码')
  if (code === null) {
    throw new PrintClientError('REQUEST_CANCELLED', '用户取消了配对')
  }
  await client.pair(code)
})

await client.connect()
const job = await client.printHTML('<h1>订单 #1001</h1>')
const result = await client.jobs.wait(job.id)
console.log(result.status, result.error)
```

中间件等待网页自行完成配对；用户取消时，本次调用以 `REQUEST_CANCELLED` 结束。配对码无效时，检查输入或生成新码后可再次发起打印。完整流程见[网页打印接入教程](https://print-studio-docs.github.io/reference/bridge)。应用应复用同一个客户端，卸载时调用 `client.dispose()`。提交成功表示任务已入队；终态 `submitted` 表示系统队列已接收。等待超时不会取消任务。

## 常见场景

以下示例使用已创建的 `client`。应用应在不再需要客户端时调用 `client.dispose()`。

### 打印 HTML 或 PDF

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

`printHTML` 接收 HTML 字符串；`printPDF` 接收 `Blob`、`ArrayBuffer` 或 `Uint8Array`。也可以分别使用 `client.print({ html, ... })` 和 `client.print({ pdf, ... })`。

### 选择打印机和打印页面

```ts
const printers = await client.printers.list()
const printer = printers.find((item) => item.isDefault)
if (!printer) throw new Error('请选择打印机')

const job = await client.printPDF(pdf, {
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

示例中的 `pdf` 是至少五页的 PDF。`printers.list()` 返回的设备包含 `id`、`displayName`、`description`、`isDefault` 和可选的 `options`。省略 `printerId` 时，桌面使用唯一默认打印机；无法确定时由桌面发起选择。页码从 1 开始，示例选中原始文档的第 1、3、5 页；范围和筛选结果须与实际页数相符。设备是否支持纸型、双面等设置取决于打印机驱动。

### 打印模板

```ts
// template 是由 Print Studio 创建或保存的模板文档。
const job = await client.print({
  document: template,
  input: { orderNo: '1001', customer: '示例客户' },
  options: { mode: 'preview' },
})
```

模板由桌面端渲染。协议要求 `document.pages` 是至少包含一个页面对象的数组；页面内容和其他模板字段由宿主渲染器解释。`document`、`html` 和 `pdf` 必须且只能提供一种，模板必须提供 `input`，没有数据时传入 `{}`。

### 查询、等待或取消任务

```ts
const job = await client.printHTML('<p>测试</p>')
const current = await client.jobs.get(job.id)
const recent = await client.jobs.list({ status: 'queued', limit: 20 })

const controller = new AbortController()
const result = await client.jobs.wait(job.id, {
  intervalMs: 500,
  timeoutMs: 60_000,
  signal: controller.signal,
})

// 需要请求取消任务时使用：await client.jobs.cancel(job.id)
```

`wait` 在 `canceled`、`failed`、`submitted` 或 `unknown` 时返回；默认轮询间隔为 500 毫秒，超时为 60 秒。中止 `signal` 或等待超时只停止等待，不会取消桌面任务；取消任务需调用 `jobs.cancel()`。`jobs.list()` 查询当前授权主体的任务。

### 连接与配对

```ts
const off = client.on('state.changed', (state) =>
  console.log('连接状态', state),
)
console.log(client.state)

off()
```

快速开始中的 `connect()` 可提前请求连接，业务方法也会按需连接。`on('authorization.required', listener)` 只通知；`use('authorization.required', middleware)` 会等待网页完成配对。并发业务调用等待同一批中间件全部结束；显式 `pair()` 只完成协议授权。会话关闭时，SDK 会结束本次等待。凭据默认按网页来源、服务地址和账号保存在浏览器 `localStorage`；存储不可用时只保存在实例内。没有有效凭据且桌面要求配对时返回 `PAIRING_CODE_REQUIRED`；配对码格式错误、过期、已使用或尝试次数超限时，`pair(code)` 返回 `PAIRING_INVALID`，可检查输入或在桌面重新生成配对码。同一实例的配对请求串行；普通授权未成功时会继续提交等待中的显式配对码，两个不同的显式码同时提交时，后一个返回 `PAIRING_IN_PROGRESS`。自动重连只用已有凭据，不触发审批、不重发业务请求；没有有效凭据时进入 `authorization-required`，由显式连接或业务请求发起授权。

`await client.test({ signal, timeoutMs: 3000 })` 使用独立临时连接握手并检查打印扩展版本，结束后关闭连接；不认证、不触发授权、不改变正式连接状态。成功表示探测时协议与打印扩展兼容，不代表已授权或能够打印。默认总超时为 10000 毫秒；连接失败、超时、取消和扩展不兼容分别返回 `CONNECT_FAILED`、`REQUEST_TIMEOUT`、`REQUEST_CANCELLED` 和 `PROTOCOL_MISMATCH`。自定义 `open` 需要为每次调用提供独立连接。

### 恢复提交结果

提交时 SDK 默认生成幂等键。若超时、断线或内部错误导致结果未知，桌面可能已接收任务：只有在同一授权主体仍有效且业务确认可以安全重试时，才使用错误对象的 `idempotencyKey`，以**相同内容和参数**再次提交；不要用新键重试同一次提交。

```ts
import { PrintClientError } from '@printstack/bridge'

const html = '<h1>订单 #1001</h1>'
const options = { copies: 1 }
let retryKey: string | undefined

try {
  await client.printHTML(html, options)
} catch (error) {
  if (
    error instanceof PrintClientError &&
    (error.code === 'CLOSED' ||
      error.code === 'INTERNAL_ERROR' ||
      error.code === 'REQUEST_TIMEOUT') &&
    error.idempotencyKey
  ) {
    retryKey = error.idempotencyKey
    console.error('提交结果未知，请先确认授权与任务状态', error)
  } else {
    throw error
  }
}

// 确认同一授权主体仍有效，并由业务决定恢复提交后：
// if (retryKey) await client.printHTML(html, { ...options, idempotencyKey: retryKey })
```

同一授权主体下，同键同请求返回原任务或收据；同键不同请求返回 `IDEMPOTENCY_CONFLICT`。新的打印任务应使用新键。重连只恢复会话，不会自动重发提交。授权被撤销或凭据丢失后重新配对会产生新的授权主体，不能仅凭旧幂等键判断可以安全重试；应先确认桌面任务记录或业务状态。SDK 不公开授权主体 ID，`account` 相同或状态为 `ready` 也不能证明主体相同。

## API

### 创建客户端

```ts
createPrintClient(options?: PrintClientOptions): PrintClient
```

| 参数 | 类型 | 说明 |
| --- | --- | --- |
| `account` | `string` | 授权账号名称，默认 `Web Print`。 |
| `url` | `string` | 桌面服务 WebSocket 地址，默认 `ws://127.0.0.1:17890/v1`。 |
| `storage` | `Pick<Storage, 'getItem' \| 'setItem' \| 'removeItem'> \| null` | 自定义凭据存储；省略使用 `localStorage`，`null` 仅在实例内保存。 |
| `open` | `TransportOpener` | 自定义协议传输连接，返回的 `TextTransport` 须实现 `bufferedBytes()`。 |
| `maxSendBufferBytes` | `number` | 本地每连接发送缓冲上限，默认 10 MiB；超限时协议运行时关闭连接。 |

### 客户端方法

| 方法或属性 | 签名或类型 | 说明 |
| --- | --- | --- |
| `connect` | `(): Promise<void>` | 连接并完成授权。 |
| `test` | `(options?: PrintClientTestOptions): Promise<void>` | 使用临时连接测试协议和打印扩展，支持 `signal` 和 `timeoutMs`。 |
| `pair` | `(code: string): Promise<void>` | 使用六位配对码授权；已就绪时直接返回。 |
| `state` | `PrintClientState` | 当前状态：`disconnected`、`connecting`、`authorization-required`、`ready`、`reconnecting`。 |
| `on` | `(event, listener): () => void` | 订阅 `state.changed` 或 `authorization.required`，返回注销函数。 |
| `use` | `(stage, middleware): () => void` | 注册可等待的中间件，当前支持 `authorization.required`，返回注销函数。 |
| `disconnect` | `(): void` | 断开连接；尚在编码的提交不会重新发起连接，后续新调用仍可重新连接。 |
| `dispose` | `(): void` | 断开并释放实例；释放后不可再使用。 |
| `print` | `(input: PrintInput): Promise<PrintJob>` | 提交模板、HTML 或 PDF。 |
| `printHTML` | `(html: string, options?: SubmitOptions): Promise<PrintJob>` | 提交 HTML。 |
| `printPDF` | `(pdf: Blob \| ArrayBuffer \| Uint8Array, options?: SubmitOptions): Promise<PrintJob>` | 提交 PDF。 |
| `printers.list` | `(): Promise<Printer[]>` | 列出可用打印机。 |
| `jobs.get` | `(id: string): Promise<PrintJob>` | 获取任务快照。 |
| `jobs.list` | `(options?: ListJobsOptions): Promise<PrintJob[]>` | 按可选 `status` 和 `limit` 筛选；`limit` 为 1–1000 的整数。 |
| `jobs.cancel` | `(id: string): Promise<PrintJob>` | 请求取消任务，返回任务快照。 |
| `jobs.wait` | `(id: string, options?: { intervalMs?: number; timeoutMs?: number; signal?: AbortSignal }): Promise<PrintJob>` | 轮询至终态；间隔和超时为正整数毫秒。 |

### 提交参数

`print` 的内容为 `{ document, input }`、`{ html }` 或 `{ pdf }` 三选一；三种形式及 `printHTML`、`printPDF` 都支持以下 `SubmitOptions`：

| 参数 | 类型 | 说明 |
| --- | --- | --- |
| `copies` | `number` | 正整数，默认 1；实际上限由桌面宿主配置。 |
| `printerId` | `string` | `printers.list()` 返回的设备 `id`；省略时由桌面确定。 |
| `idempotencyKey` | `string` | 1–128 字符；省略时自动生成。 |
| `options` | `PrintSettings` | 可选打印设置，见下表。 |

`PrintSettings` 字段均可省略：

| 参数 | 可选值或类型 | 说明 |
| --- | --- | --- |
| `mode` | `'preview' \| 'silent'` | 默认预览并等待确认；`silent` 不显示预览。 |
| `paperName` | `'A0'`–`'A6'`、`'Legal'`、`'Letter'`、`'Tabloid'` | 标准纸张名称。 |
| `orientation` | `'portrait' \| 'landscape'` | 省略时沿用源页面方向。 |
| `duplex` | `'none' \| 'long-edge' \| 'short-edge'` | 单面、长边翻转或短边翻转。 |
| `grayscale` | `boolean` | 是否灰度打印。 |
| `pageRanges` | `{ from: number; to: number }[]` | 从 1 开始的闭区间；指定时不能为空，省略选择所有页。 |
| `pageParity` | `'all' \| 'odd' \| 'even'` | 按原始页码筛选奇偶页。 |
| `scaling` | `{ mode: 'fit' \| 'actual' \| 'shrink' } \| { mode: 'custom'; percent: number }` | 省略时按实际大小；自定义百分比为 10–200 的整数。 |

默认协议消息上限为 5 MiB。提交请求需要预留 RPC 信封空间，HTML 和 PDF 编码为 Base64 后计入请求大小，超限会返回 `MESSAGE_TOO_LARGE`。

### 任务结果与错误

`PrintJob` 包含 `id`、`status`、`printerName`、`sequence`、`source`、`createdAt`、`updatedAt`、`warnings` 和可选的 `error`。时间为 Unix 毫秒时间戳，`id` 用于后续查询、等待和取消。

```ts
// 返回快照示例；实际 ID、来源和状态由桌面宿主决定。
const job = {
  id: 'job-1001',
  status: 'queued',
  printerName: 'Office Printer',
  sequence: 1,
  source: 'web',
  createdAt: 1730000000000,
  updatedAt: 1730000000000,
  warnings: [],
}
```

| 状态         | 含义                                     |
| ------------ | ---------------------------------------- |
| `queued`     | 等待处理。                               |
| `rendering`  | 正在渲染。                               |
| `previewing` | 等待预览确认。                           |
| `submitting` | 正在提交给系统。                         |
| `submitted`  | 系统已接收。                             |
| `canceled`   | 提交前或由系统取消。                     |
| `failed`     | 处理失败，可查看 `error` 和 `warnings`。 |
| `unknown`    | 无法确认提交结果。                       |

网页客户端的 Promise 失败使用 `PrintClientError`；创建客户端及 `on`、`use` 等同步调用的失败也使用此类型。`code` 的完整范围由 `PrintClientErrorCode` 类型和 `PRINT_CLIENT_ERROR_CODES` 常量提供，按 `code` 控制流程，不依赖 `message`。连接器的普通异常返回 `CONNECT_FAILED`；未预料的本地异常和不认识的对端错误码返回 `INTERNAL_ERROR`。原始错误保存在 `cause`，可能需要沿错误链查看；事件监听器自身的异常只记录到控制台，不会变成客户端方法的失败。

`print` 在取得或生成幂等键后的失败会附带 `idempotencyKey`，但这不代表任务一定未入队或可以重试。对于 `INTERNAL_ERROR` 等无法确认提交结果的情况，保留原始请求和幂等键，先核查任务状态。完整错误码、处理方式及 Studio 集成的错误边界见 [Bridge 错误处理](https://print-studio-docs.github.io/reference/bridge#错误处理与幂等恢复)。

## Print Studio 集成

安装 `@printstack/print-studio` 后，可注册插件，将当前设计器模板交给桌面打印。以下复用[网页打印接入教程](https://print-studio-docs.github.io/reference/bridge)中的 `print-client.ts`：

```ts
import { createDesigner } from '@printstack/print-studio'
import { createPrintPlugin } from '@printstack/bridge/studio'
import { client } from './print-client'

const studio = createDesigner()
await studio.plugins.use(createPrintPlugin({ client }))

await client.connect()
const job = await studio.print(
  { orderNo: '1001' },
  {
    target: 'desktop',
    options: { mode: 'silent' },
  },
)
console.log(job.id)
```

打印前需在设计器中加载业务模板。插件复用同一个客户端及其配对中间件；`studio.print()` 的提交错误仍由业务页面处理。`createPrintPlugin({ client, defaultTarget: 'desktop' })` 可将桌面设为默认输出目标；显式指定的 `target` 优先。无界面打印器可使用 `createPrintTarget({ client })` 注册桌面目标。卸载插件会注销目标，客户端仍由调用方管理。

## 契约与发布

根入口提供网页 SDK、跨端打印类型与校验、`printClientContract`（`print` v1）、`pairingContract`（`pairing` v1）及宿主注册函数 `registerPrintClient`。两端须同步更新；旧 `client.*` 和此前 Protocol 包提供的打印扩展不兼容。网页 SDK 的调用方式不变。从 `@printstack/bridge/studio` 导入 `createPrintPlugin` 和 `createPrintTarget` 接入 Studio。

直接使用扩展时，`pairing.pair` 不要求已有会话授权；`print.printers.list` 和 `print.jobs.submit/get/list/cancel` 要求授权。方法的 `params` 和 `result` 是协议负载编解码器：发送端使用 `encode`，接收端使用 `decode`。传输和编解码由 Protocol 运行时执行。

容量边界、持续压测结果与复现命令见 [Bridge 容量验证](tests/CAPACITY.md)。

在仓库根目录运行 `pnpm bridge:build` 构建，`pnpm bridge:pack` 打包，`pnpm bridge:publish:dry-run` 预检，或 `pnpm bridge:publish` 发布到 npm。发布前运行 `pnpm release:check`；协议包单独构建和发布，发布客户端前应确保其依赖版本可从目标 npm registry 获取。
