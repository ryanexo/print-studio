# Bridge 打印桥接

`@printstack/bridge` 提供网页打印 SDK、跨端打印契约、宿主注册接口和 Print Studio 集成。网页提交 HTML、PDF 或模板任务；桌面客户端负责授权、渲染并把任务提交系统打印队列。

浏览器无法直接访问用户电脑的打印机与系统队列。桌面客户端在本机提供 WebSocket 服务（默认 `ws://127.0.0.1:17890/v1`），SDK 负责连接、配对、认证和请求编码；打印执行全部发生在桌面端。

## 什么场景使用

- 业务网页需要调用操作员电脑上的打印机：面单、标签、单据、报表。
- 嵌入 Print Studio 设计器，为设计器增加「桌面打印」输出目标。
- 只在浏览器内打印或导出 PDF 时不需要本包，使用 [createPrinter()](./renderer)；自建打印宿主或扩展通信能力时直接使用[打印协议](./protocol)。

## 安装

```bash
pnpm add @printstack/bridge
```

根入口和 `/studio` 均提供 ESM 和 CommonJS。`@printstack/protocol` 是 SDK 的依赖，随安装自动引入，一般无需直接使用。使用 Studio 插件时另装 `@printstack/print-studio`。

不使用构建工具时，可部署包中的 `dist/browser/bridge.es.js` 或 `dist/browser/bridge.iife.js`。浏览器产物包含 Protocol 运行时，并同时提供根入口和 Studio 插件 API；IIFE 通过 `window.PrintBridge` 访问。

使用前需要：

1. 在运行网页的电脑上启动 Print Studio 桌面客户端，确保系统存在可用打印机。
2. 首次连接时在桌面确认授权；桌面启用配对码模式时，先在桌面「网页配对」生成一次性配对码。

## 完整接入示例

在应用中创建一个 Bridge 客户端，注册配对中间件。业务页面调用 `printOrder()` 时，`connect()` 会等待弹窗中的配对完成；用户取消时停止本次操作。

```ts
// print-client.ts
import { createPrintClient, PrintClientError } from '@printstack/bridge'

export const client = createPrintClient({ account: '订单工作台' })

client.use('authorization.required', async () => {
  const code = window.prompt('请输入桌面客户端生成的六位配对码')
  if (code === null) {
    throw new PrintClientError('REQUEST_CANCELLED', '用户取消了配对')
  }
  await client.pair(code)
})

export async function printOrder() {
  try {
    await client.connect()
    const job = await client.printHTML('<h1>订单 #1001</h1>')
    console.log('已入队，任务号：', job.id)
    return job
  } catch (error) {
    if (
      error instanceof PrintClientError &&
      error.code === 'REQUEST_CANCELLED'
    ) {
      return
    }
    throw error
  }
}
```

从打印按钮调用 `printOrder()`，在提交期间禁用按钮以防误触。拿到 `job.id` 后可按需调用 `client.jobs.wait(job.id)`；等待失败只影响状态查询，不会取消已提交的任务。默认在桌面显示预览；`submitted` 表示系统打印队列已接收。应用不再使用该客户端时调用 `client.dispose()`。

配对码通过 `window.prompt()` 输入，随后仍需在桌面客户端确认授权。配对码无效时，`pair()` 会返回 `PAIRING_INVALID`；检查输入或生成新码后，可以再次发起打印。

## 事件与中间件

`client.on(event, listener)` 用于通知，支持多个监听器。SDK 同步调用监听器，不等待其 Promise，也不读取返回值。`client.use(stage, middleware)` 用于让当前授权流程等待，按注册顺序执行并等待每个中间件。两者都返回注销函数；中间件注销影响之后的执行批次。连接状态初始值从 `client.state` 读取，事件只通知后续变化。

| 名称 | 注册方式 | 触发和负载 |
| --- | --- | --- |
| `state.changed` | `on` | 当前连接状态变化，负载为 `PrintClientState`。 |
| `authorization.required` | `on`、`use` | 一次按需授权尝试收到 `PAIRING_CODE_REQUIRED`。负载为 `{ error: PrintClientError }`；先通知事件，再运行中间件。 |

```ts
const offState = client.on('state.changed', (state) => console.log(state))
const offAuthorization = client.on('authorization.required', () => {
  console.log('请在桌面客户端生成配对码')
})
// 页面卸载时调用 offState() 和 offAuthorization()。
```

只有事件监听器时，导致该事件的 `connect()` 或业务调用仍会收到 `PAIRING_CODE_REQUIRED`。应用也可以用事件打开独立的配对界面，自行调用 `pair()`，再由用户发起打印。若要让同一次调用等待，在中间件中等待应用交互并调用 `pair()`；不要在中间件内等待 `connect()`、打印或查询等同样依赖本批授权的操作。并发的 `connect()` 和尚未发送的业务请求共享一次授权等待；中间件抛出的错误终止等待，若所有中间件返回后会话仍未授权，则仍返回 `PAIRING_CODE_REQUIRED`。会话关闭时，SDK 会以 `CLOSED` 结束本次等待，即使中间件尚未返回。应用自行管理弹窗；中间件稍后完成也不会恢复原调用。

## 连接与配对

`connect()` 或打印和查询方法都会按需连接并授权。凭据按网页来源、服务地址和账号保存在浏览器 `localStorage`；存储不可用或传入 `storage: null` 时仅保存在实例内。已有有效凭据时自动认证；凭据被桌面拒绝时清除并要求重新授权。

`client.test({ signal, timeoutMs })` 使用独立临时连接完成握手并检查打印扩展版本，结束后关闭连接，不认证、不触发授权，也不改变正式连接状态。默认总超时为 10000 毫秒；连接失败、超时、取消和扩展不兼容分别返回 `CONNECT_FAILED`、`REQUEST_TIMEOUT`、`REQUEST_CANCELLED` 和 `PROTOCOL_MISMATCH`。成功不代表已授权或能够打印。自定义 `open` 需要为每次调用提供独立连接。

- 不使用中间件时，可以捕获 `PAIRING_CODE_REQUIRED` 后自行调用 `pair(code)`。配对码格式错误、过期、已使用或尝试次数超限返回 `PAIRING_INVALID`；已有显式配对在途时提交不同的码返回 `PAIRING_IN_PROGRESS`。
- 自动重连只使用已有凭据，不触发桌面审批或配对中间件，也不重发业务请求。如果状态变为 `authorization-required`，用户可重新发起连接或打印。连接状态与已提交的任务状态相互独立。

## 提交打印

`print` 恰好接收三种内容之一；`printHTML` 与 `printPDF` 是 HTML 和 PDF 形式的便捷封装：

| 内容 | 字段 | 说明 |
| --- | --- | --- |
| 模板 | `document` + `input` | 由桌面端渲染。协议要求 `document.pages` 是至少包含一个页面对象的数组；`input` 必填，没有数据时传 `{}`。 |
| HTML | `html` | UTF-8 字符串。 |
| PDF | `pdf` | `Blob`、`ArrayBuffer` 或 `Uint8Array`。 |

```ts
const printers = await client.printers.list()
const printer = printers.find((item) => item.isDefault)

const htmlJob = await client.printHTML('<h1>发货单</h1>', {
  copies: 2,
  options: { paperName: 'A4', orientation: 'portrait' },
})

const pdfJob = await client.printPDF(pdfBlob, {
  printerId: printer?.id,
  options: { mode: 'silent', scaling: { mode: 'fit' } },
})

// template 是由 Print Studio 创建或保存的模板文档。
const job = await client.print({
  document: template,
  input: { orderNo: '1001' },
  options: { mode: 'preview' },
})
```

### 提交参数

三种内容形式都支持以下 `SubmitOptions`：

| 参数 | 类型 | 说明 |
| --- | --- | --- |
| `copies` | `number` | 正整数，默认 1；桌面默认上限 100。 |
| `printerId` | `string` | `printers.list()` 返回的设备 `id`；省略时由桌面确定。 |
| `idempotencyKey` | `string` | 1–128 字符；省略时自动生成，详见[错误处理](#错误处理与幂等恢复)。 |
| `options` | `PrintSettings` | 打印执行参数，见下表。 |

`PrintSettings` 字段均可省略；设备是否支持取决于系统与驱动：

| 参数 | 可选值 | 省略时 |
| --- | --- | --- |
| `mode` | `'preview'` \| `'silent'` | 预览并等待确认。 |
| `paperName` | `'A0'`–`'A6'`、`'Legal'`、`'Letter'`、`'Tabloid'` | 使用源页面纸张。 |
| `orientation` | `'portrait'` \| `'landscape'` | 使用源页面方向。 |
| `duplex` | `'none'` \| `'long-edge'` \| `'short-edge'` | 单面。 |
| `grayscale` | `boolean` | 彩色。 |
| `pageRanges` | `{ from: number; to: number }[]` | 所有页；页码从 1 开始且包含两端。 |
| `pageParity` | `'all'` \| `'odd'` \| `'even'` | 按原始页码筛选。 |
| `scaling` | `{ mode: 'fit' \| 'actual' \| 'shrink' }` 或 `{ mode: 'custom'; percent: number }` | 实际大小；自定义百分比为 10–200 的整数。 |

### 消息与数量预算

- 协议消息默认上限 5 MiB，包含请求信封；HTML 和 PDF 经 Base64 编码后计入。SDK 导出 `MAX_SUBMIT_BYTES`（可提交的 JSON 字节数）和 `MAX_DIRECT_BYTES`（直接内容编码前的字节上限），可在提交前预检。
- 宿主默认限制（桌面可配置）：单次最多 100 份，模板最多 500 页，队列最多保留 500 个任务。
- 提交请求的本地超时为 120 秒；超时不代表桌面未接收，恢复方式见[错误处理与幂等恢复](#错误处理与幂等恢复)。

## 查询与等待任务

```ts
const current = await client.jobs.get(job.id)
const recent = await client.jobs.list({ status: 'queued', limit: 20 })
const controller = new AbortController()
const result = await client.jobs.wait(job.id, {
  intervalMs: 500,
  timeoutMs: 60_000,
  signal: controller.signal,
})
// 需要请求取消时：await client.jobs.cancel(job.id)
```

- `jobs.wait()` 每 500 毫秒轮询一次、60 秒超时；两个参数均为 1–2,147,483,647 的整数毫秒。到达 `canceled`、`failed`、`submitted` 或 `unknown` 任一终态时返回。
- 中止 `signal` 或等待超时只停止等待（抛出 `REQUEST_CANCELLED` / `REQUEST_TIMEOUT`），**不会取消桌面任务**；取消任务需调用 `jobs.cancel()`，且只有提交系统前的任务可取消。
- `jobs.get()` 和 `jobs.list()` 按当前授权主体查询，`limit` 为 1–1000 的整数。重新配对后是新的授权主体，无法通过网页 SDK 查询原主体的任务；可在桌面客户端查看任务记录。
- 当前 SDK 通过查询和轮询获取状态，不提供任务变更订阅。

`PrintJob` 不包含打印内容：

| 字段                     | 类型        | 含义                               |
| ------------------------ | ----------- | ---------------------------------- |
| `id`                     | `string`    | 任务 ID，用于查询、等待和取消。    |
| `status`                 | `JobStatus` | 当前阶段，见下表。                 |
| `printerName`、`source`  | `string`    | 系统队列名称与任务来源。           |
| `sequence`               | `number`    | 桌面队列分配的顺序编号。           |
| `createdAt`、`updatedAt` | `number`    | Unix 毫秒时间戳。                  |
| `warnings`               | `string[]`  | 处理期间的警告，无警告时为空数组。 |
| `error`                  | `string?`   | 宿主记录的错误说明。               |

| 状态         | 含义                                                 |
| ------------ | ---------------------------------------------------- |
| `queued`     | 已入队，等待处理。                                   |
| `rendering`  | 正在渲染。                                           |
| `previewing` | 等待桌面确认预览。                                   |
| `submitting` | 正在提交系统队列。                                   |
| `submitted`  | 系统已接收；不代表实际出纸。                         |
| `canceled`   | 提交前取消，或系统报告取消。                         |
| `failed`     | 处理失败，查看 `error` 和 `warnings`。               |
| `unknown`    | 提交结果无法确认；检查设备与系统队列后决定是否重打。 |

## 错误处理与幂等恢复

先区分错误发生的阶段，再决定下一步：

| 阶段 | 情况 | 处理 |
| --- | --- | --- |
| 连接或提交前授权 | `PAIRING_CODE_REQUIRED` | 输入配对码并在桌面确认；完成后重新调用原来的业务操作。 |
| 输入配对码 | `PAIRING_INVALID` | 检查六位数字；码过期、已使用或尝试次数超限时在桌面生成新码。 |
| 提交过程中 | `CLOSED` 或 `REQUEST_TIMEOUT` | 桌面可能已经接收，保留内容、参数和幂等键，先确认授权主体及任务状态。 |
| 已收到任务号后等待 | 等待失败或超时 | 保留 `job.id`；任务可能仍在执行。不要重新提交，连接恢复后可尝试查询或继续等待。 |

网页客户端的 Promise 失败、创建客户端及 `on`、`use` 等同步调用的失败均为 `PrintClientError`。`code` 的类型是 `PrintClientErrorCode`，运行时完整集合通过 `PRINT_CLIENT_ERROR_CODES` 导出。按 `code` 控制流程；`message` 用于诊断，不是稳定分支条件。

未知的本地异常和 SDK 不认识的对端错误码归为 `INTERNAL_ERROR`，原始错误保存在 `cause`；提交可能多层包装，可沿 `cause` 链查看。例如远端新增错误码会保留在底层 `ProtocolError.code` 中。`print` 在取得或生成幂等键后的失败会附带 `idempotencyKey`，但携带键不代表任务一定未入队或可以重试。生成键前的失败可能没有该字段。

| 错误码 | 原因与处理 |
| --- | --- |
| `CONNECT_FAILED` | 传输连接器抛出普通异常；检查桌面客户端、地址和端口。 |
| `PAIRING_CODE_REQUIRED` / `PAIRING_INVALID` | 需要配对码，或配对码无效；取得新码后 `pair(code)`。 |
| `PAIRING_IN_PROGRESS` | 当前有不同配对码的请求在途；等待其结束。 |
| `AUTHENTICATION_REQUIRED` / `AUTHENTICATION_FAILED` | 缺少授权或桌面拒绝授权；检查授权状态，并按业务流程重新授权。 |
| `ALREADY_AUTHENTICATED` | 当前会话已认证；不要重复认证。 |
| `PROTOCOL_MISMATCH` | 桌面与 SDK 的契约版本不匹配；同步升级两端。 |
| `INVALID_PARAMS` / `MESSAGE_TOO_LARGE` | 参数不合法或超过消息预算；修正后重新提交。 |
| `PRINTER_UNAVAILABLE` | 桌面找不到可用的目标打印机；检查设备或选择其他打印机。 |
| `PRINTER_SELECTION_CANCELLED` | 桌面端打印机选择被取消；需要时重新发起操作。 |
| `QUEUE_FULL` / `SERVER_BUSY` / `CLIENT_OVERLOADED` | 队列或请求容量已满；稍后重试。提交操作应结合结果状态和幂等键判断。 |
| `IDEMPOTENCY_CONFLICT` | 同一幂等键对应了不同请求；新任务使用新键。 |
| `JOB_NOT_FOUND` / `JOB_NOT_CANCELLABLE` | 任务不存在或当前状态不允许取消。 |
| `REQUEST_TIMEOUT` / `CLOSED` / `NOT_CONNECTED` | 请求超时、连接关闭或连接尚未就绪；处理方式取决于是提交失败还是等待失败。 |
| `REQUEST_CANCELLED` | 请求或等待被中止；取消等待不等于取消任务。 |
| `HANDSHAKE_REQUIRED` / `INVALID_REQUEST` / `METHOD_NOT_FOUND` | 握手、响应或协商的方法不符合协议；检查两端版本和宿主实现。 |
| `INTERNAL_ERROR` | 未预料的本地或宿主错误，或 SDK 不认识的对端错误码；查看 `cause` 和桌面日志。提交结果可能未知，先核查任务状态，再按幂等恢复流程处理。 |

`use` 中间件的异常随当前操作传播并遵循上述规则；中间件可抛出已知的 `PrintClientError` 表达业务取消。`on` 监听器的异常只记录到控制台，不会变成客户端方法的失败。Studio 的桌面目标将提交错误传给调用方；Studio 自身在调用目标前发生的错误、其他打印目标的错误，以及直接使用 Protocol 或契约校验器时的错误不属于网页客户端错误范围。

提交时 SDK 默认生成幂等键。如果提交超时、断线或出现内部错误导致结果未知，可以先保存错误对象携带的键，以及提交时的内容和参数，供后续恢复使用：

```ts
import { PrintClientError } from '@printstack/bridge'
import { client } from './print-client'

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
```

如果确认仍是**同一授权主体**，且业务决定恢复提交，可以用保存的 `retryKey` 和完全相同的内容、参数再次调用 `client.printHTML(html, { ...options, idempotencyKey: retryKey })`。桌面仍保留对应记录时，同键同请求返回原任务或收据；同键不同请求返回 `IDEMPOTENCY_CONFLICT`。不要为同一次提交生成新键。自动重连只恢复会话，不会重发提交。

如果提交过程中授权被撤销，桌面会断开当前会话，提交通常以 `CLOSED` 失败，结果可能已经被桌面接收。重新配对会创建新的授权主体；新的主体与旧主体的幂等记录不共享，因此不能仅凭原幂等键判断可以安全重试。此时先通过桌面任务记录或业务状态确认是否已入队，再决定是否提交新的任务。SDK 不公开授权主体 ID，`account` 相同或状态为 `ready` 也不能证明主体相同。

## API 一览

### 创建客户端

```ts
createPrintClient(options?: PrintClientOptions): PrintClient
```

| 参数 | 类型 | 说明 |
| --- | --- | --- |
| `account` | `string` | 桌面授权界面展示的账号名，默认 `Web Print`；非空、最多 128 字符。 |
| `url` | `string` | 桌面服务 WebSocket 地址，默认 `ws://127.0.0.1:17890/v1`。 |
| `storage` | `Pick<Storage, 'getItem' \| 'setItem' \| 'removeItem'> \| null` | 自定义凭据存储；省略使用 `localStorage`，`null` 仅在实例内保存。 |
| `open` | `TransportOpener` | 自定义传输连接器；返回的传输须实现 `bufferedBytes()`。 |
| `maxSendBufferBytes` | `number` | 本地每连接发送缓冲上限，默认 10 MiB；超限运行时关闭连接。 |
| `timers` | `Timers` | 连接与重连的计时实现，测试可注入虚拟时间。 |

### 客户端方法

| 方法或属性 | 签名 | 说明 |
| --- | --- | --- |
| `connect` | `(): Promise<void>` | 连接并完成授权；若已有授权中间件在执行，等待该批次完成。 |
| `test` | `(options?: PrintClientTestOptions): Promise<void>` | 测试协议与打印扩展，支持 `signal` 和 `timeoutMs`。 |
| `pair` | `(code: string): Promise<void>` | 校验六位配对码的格式，尚未授权时向桌面提交。 |
| `state` | `PrintClientState` | 当前连接状态。 |
| `on` | `(event, listener): () => void` | 订阅[具名事件](#事件与中间件)，返回注销函数。状态订阅用 `on('state.changed', listener)`。 |
| `use` | `(stage, middleware): () => void` | 注册[中间件](#事件与中间件)，返回注销函数。 |
| `disconnect` | `(): void` | 断开连接并停止重连；之后可再次连接。 |
| `dispose` | `(): void` | 断开并释放实例；释放后不可再使用。 |
| `print` | `(input: PrintInput): Promise<PrintJob>` | 提交模板、HTML 或 PDF。 |
| `printHTML` | `(html, options?): Promise<PrintJob>` | 提交 HTML。 |
| `printPDF` | `(pdf, options?): Promise<PrintJob>` | 提交 PDF。 |
| `printers.list` | `(): Promise<Printer[]>` | 列出设备：`id`、`displayName`、`description`、`isDefault` 与可选 `options`。 |
| `jobs.get` | `(id): Promise<PrintJob>` | 获取任务快照。 |
| `jobs.list` | `(options?): Promise<PrintJob[]>` | 按可选 `status` 与 `limit` 筛选。 |
| `jobs.cancel` | `(id): Promise<PrintJob>` | 请求取消任务，返回任务快照。 |
| `jobs.wait` | `(id, options?): Promise<PrintJob>` | 轮询至终态。 |

## 扩展

### 接入 Print Studio 设计器

安装 `@printstack/print-studio` 后，用插件把「桌面打印」注册为设计器输出目标，浏览器打印保持可用：

```ts
import { createDesigner } from '@printstack/print-studio'
import { createPrintPlugin } from '@printstack/bridge/studio'
import { client } from './print-client'

const studio = createDesigner()
await studio.plugins.use(createPrintPlugin({ client }))

await client.connect()
const job = await studio.print(
  { orderNo: '1001' },
  { target: 'desktop', options: { mode: 'silent' } },
)
```

- 示例复用前文已注册配对中间件的 `print-client.ts`，并假设设计器中已加载业务模板。插件调用同一个客户端；业务页面仍需处理提交结果，参见[错误处理与幂等恢复](#错误处理与幂等恢复)。
- `createPrintPlugin({ client, defaultTarget: 'desktop' })` 可将桌面设为默认输出目标；显式指定的 `target` 优先。
- 插件向 `designer.print.targets` 扩展点注册 `id` 为 `desktop` 的目标；卸载插件会注销目标，共享客户端仍由调用方释放。
- 无界面打印器可改用 `createPrintTarget({ client })` 注册同一目标。

### 自建打印宿主

网页之外的桌面宿主可复用同一契约：用协议包创建 `Server` 后调用 `registerPrintClient(server, handlers)` 一次性注册打印与配对扩展。契约版本为 `print` v1 与 `pairing` v1，两端须同步升级：

- `pairing.pair`（`{ account, code? }` → `{ token }`）是 `negotiated` 级别，不要求会话已认证。
- `print.printers.list` 与 `print.jobs.submit/get/list/cancel` 要求认证。
- 契约的 `params` / `result` 同时是校验器：发送端 `encode`、接收端 `decode`；宿主可直接复用做请求校验。

需要打印之外的新方法或事件时，直接定义[协议扩展契约](./protocol#扩展新功能)并注册；打印与配对契约由 `@printstack/bridge` 提供，不从协议包导出。

## 配合事项

1. 桌面客户端必须在本机运行，且网页来源在桌面允许的接入范围内；跨网络或 HTTPS 页面访问本机服务时按桌面说明启用 TLS。
2. 授权与配对依赖用户在桌面确认；无人值守场景使用 `silent` 模式并预先确定 `printerId`。
3. `submitted` 不是出纸回执；需要确认结果时用 `jobs.wait()` 或后续查询。
4. 大内容先检查 `MAX_SUBMIT_BYTES` / `MAX_DIRECT_BYTES`；超限返回 `MESSAGE_TOO_LARGE`。
5. 凭据存储在浏览器 `localStorage`；对安全有要求时传入 `storage: null` 或自实现存储。
6. 页面或组件卸载时调用 `client.dispose()`；不要在提交后立即销毁实例。

## 深入阅读

- [打印协议](./protocol)：Bridge 使用的传输、握手与扩展机制。
- 仓库内完整参考：`packages/bridge/README.md`（SDK 与契约）、`apps/desktop/README.md` 的「网页接入」（桌面端视角的接入示例）与[桌面打印连接](./client)。
