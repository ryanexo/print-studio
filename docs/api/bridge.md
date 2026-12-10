# 桌面桥接接口

<ApiDoc name="@printstack/bridge" kind="module">
  提供网页端桌面打印客户端（<code>createPrintClient</code>）、共享打印与配对契约（<code>printClientContract</code> / <code>pairingContract</code>）、宿主注册入口（<code>registerPrintClient</code>）及 Print Studio 集成子入口（<code>@printstack/bridge/studio</code>）。
</ApiDoc>

## 创建客户端 createPrintClient()

```ts
import { createPrintClient, DEFAULT_URL } from '@printstack/bridge'
import type { PrintClient, PrintClientOptions } from '@printstack/bridge'

const client: PrintClient = createPrintClient({
  account: '订单工作台',
  url: DEFAULT_URL, // 'ws://127.0.0.1:17890/v1'
})
```

<ApiParams
  label="PrintClientOptions"
  :rows="[
    { name: 'account', type: 'string', default: &quot;'Web Print'&quot;, description: '桌面授权确认弹窗展示的账号名称（非空，最长 128 字符）' },
    { name: 'url', type: 'string', default: &quot;'ws://127.0.0.1:17890/v1'&quot;, description: '本地桌面打印服务 WebSocket 地址' },
    { name: 'storage', type: &quot;Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null&quot;, default: 'localStorage', description: '凭据持久化存储；传 null 时仅在实例内存保存' },
    { name: 'open', type: 'TransportOpener', description: '自定义传输连接器；返回的传输对象须同步实现 bufferedBytes()' },
    { name: 'maxSendBufferBytes', type: 'number', default: '10485760 (10 MiB)', description: '本地单连接发送缓冲上限，超限关闭连接' },
    { name: 'timers', type: 'Timers', description: '自定义计时器实现（用于单测注入虚拟时钟）' },
  ]"
/>

## PrintClient 实例成员

从 Bridge 2.x 升级：`connect()` 不再触发授权，`use()` 和 `authorization.required` 事件已移除。改用 `connect()` 的返回值或 `state.changed` 判断是否需要授权，再由用户操作调用 `pair(code?)`。

<ApiParams
  label="成员"
  :rows="[
    { name: 'capabilities', type: 'PrintClientCapabilities', description: 'print、updateCheck、updateUpload 分别表示已协商提交打印、查询升级、完整上传功能；未就绪时均为 false，不表示已授权' },
    { name: 'state', type: 'PrintClientState', description: '当前连接状态（5 态之一）' },
    { name: 'connect()', type: &quot;() => Promise<'ready' | 'authorization-required'>&quot;, description: '建立正式连接，仅尝试已有凭据；连接或协议失败时抛错' },
    { name: 'test(options?)', type: '(options?: PrintClientTestOptions) => Promise<void>', description: '通过独立临时连接探测协议与 print v1 扩展兼容性，默认总超时 10000ms，不触发授权' },
    { name: 'pair(code?)', type: '(code?: string) => Promise<void>', description: '显式申请授权；可传六位配对码，需配对码但未传时返回 PAIRING_CODE_REQUIRED' },
    { name: 'on(event, listener)', type: '(event, listener) => () => void', description: &quot;订阅 'state.changed'（同步通知，不等待 Promise），返回注销函数&quot; },
    { name: 'disconnect()', type: '() => void', description: '主动断开连接并停止自动重连，后续可再次 connect()' },
    { name: 'dispose()', type: '() => void', description: '断开连接并永久释放实例，释放后不可再用' },
    { name: 'print(input)', type: '(input: PrintInput) => Promise<PrintJob>', description: '提交模板（document + input）、HTML 或 PDF 任务' },
    { name: 'printHTML(html, options?)', type: '(html: string, options?: SubmitOptions) => Promise<PrintJob>', description: '提交 UTF-8 HTML 字符串打印任务' },
    { name: 'printPDF(pdf, options?)', type: '(pdf: Blob | ArrayBuffer | Uint8Array, options?: SubmitOptions) => Promise<PrintJob>', description: '提交 PDF 二进制打印任务' },
    { name: 'printers.list()', type: '() => Promise<Printer[]>', description: '获取桌面可用打印机列表（含 id、displayName、description、isDefault、options?）' },
    { name: 'jobs.get(id)', type: '(id: string) => Promise<PrintJob>', description: '按当前授权主体查询单条任务快照' },
    { name: 'jobs.list(options?)', type: '(options?: { status?: JobStatus; limit?: number }) => Promise<PrintJob[]>', description: '查询当前授权主体任务列表（limit 范围 1–1000）' },
    { name: 'jobs.cancel(id)', type: '(id: string) => Promise<PrintJob>', description: '请求取消尚未提交至系统队列的任务' },
    { name: 'jobs.wait(id, options?)', type: '(id: string, options?: { intervalMs?: number; timeoutMs?: number; signal?: AbortSignal }) => Promise<PrintJob>', description: '轮询至终态（默认 500ms 间隔、60000ms 超时）；超时或中止不会取消桌面任务' },
  ]"
/>

正式会话需要至少一个已协商的打印或升级方法；均未协商时以 `PROTOCOL_MISMATCH` 断开并停止自动重连。业务方法按需建立连接，退避期间共享下一次重连尝试（显式 `connect()` 可立即重试），但无有效凭据时返回 `AUTHENTICATION_REQUIRED`；只有 `pair()` 会申请新授权。刷新页面时可用 `connect()` 恢复已有授权。当前实例的凭据被拒后，重连不会改用其他实例写入的令牌，需由用户重新授权。

## Desktop 公开信息

`client.getDesktopInfo<K extends DesktopInfoKey>(keys: readonly K[], options?: PrintClientTestOptions): Promise<Partial<Pick<DesktopInfo, K>>>` 查询公开信息。优先复用已就绪的正式连接（包括等待授权的连接）；没有就绪连接时才打开并释放临时连接。复用时查询失败不会另建连接重试，取消查询不会关闭正式连接。支持 `options.signal`；`options.timeoutMs` 分别限制建连（含握手）和查询请求，默认各 10000 毫秒。查询本身不发起认证或配对。

`desktopInfoContract` 是独立的 `desktop-info` v1 扩展。`desktop-info.get` 使用 `negotiated` 访问级，接收 `{ keys }`，每次可传 1–32 个不重复的字段名（1–64 个 ASCII 字母或数字，以小写字母开头）。结果仅包含已请求且已开放的字段；未知或未注册的字段省略，扩展未协商时返回 `METHOD_NOT_FOUND`。

宿主用 `registerDesktopInfo(server, { pairingMode: () => mode })` 注册公开字段读取器。新增字段需在共享契约中定义并校验其值，并由宿主显式注册读取器。当前 Desktop 仅开放 `pairingMode: 'approval' | 'code'`。

## 离线软件升级

`client.updates.check(offer: DesktopUpdateOffer, options?: { signal?: AbortSignal })` 通过已配对连接查询 `{ version: string; available: boolean }`。桌面端验证清单签名，返回用于升级比较的本机版本及目标是否较新；不会占用暂存槽或请求本机接收。旧宿主未协商此能力时返回 `METHOD_NOT_FOUND`。

`client.updates.upload(offer: DesktopUpdateOffer, installer: Blob, options?: DesktopUpdateUploadOptions)` 复用已配对连接。`offer` 为 `{ manifest: string, signature: string }`：`manifest` 是签名覆盖的原始 UTF-8 JSON（不应重新序列化），`signature` 是 Ed25519 签名的 Base64 文本。版本 1 清单包含 `schema: 1`、`product: 'org.printstack.studio.client'`、`platform: 'win32'`、`arch: 'x64'`、稳定版 `version`、`size`（字节数）和 `sha512`（小写十六进制）。

`options.signal` 可取消上传；`options.onProgress(receivedBytes, totalBytes)` 在分块得到确认后调用。返回 `{ status: 'ready' | 'current' | 'declined' | 'incompatible' }`；`ready` 只表示包已校验，不代表已安装。未协商扩展返回 `METHOD_NOT_FOUND`，清单、签名或安装包无效返回 `INVALID_PARAMS`，另一个升级占用暂存槽时返回 `SERVER_BUSY`。断线后不能使用旧传输标识。

宿主可用 `registerDesktopUpdate(server, handlers)` 独立注册 `desktopUpdateContract`。可选的 `update.check` 用于验签和版本比较；`update.offer` 等待本地批准并发放会话绑定的 `transferId`；`update.append` 接收 `{ bytes, offset, transferId }` 并返回下一偏移；`update.finish` 校验完整包；`update.cancel` 清理未完成传输。扩展不提供远程安装或重启方法。

## 提交参数 SubmitOptions 与 PrintSettings

<ApiParams
  label="SubmitOptions"
  :rows="[
    { name: 'signal', type: 'AbortSignal', description: '取消本次调用，不发送到宿主；发送前中止不会提交，发送后中止不保证撤回任务' },
    { name: 'copies', type: 'number', default: '1', description: '打印份数（正整数，桌面默认上限 100）' },
    { name: 'printerId', type: 'string', description: '目标打印机 ID（取自 printers.list()）；省略时由桌面决定' },
    { name: 'idempotencyKey', type: 'string', description: '幂等键（1–128 字符）；省略时自动生成' },
    { name: 'options', type: 'PrintSettings', description: '纸张、方向、双面、灰度、页码范围与缩放配置，见下表' },
  ]"
/>

| `PrintSettings` 字段 | 可选值 | 省略默认行为 |
| --- | --- | --- |
| `mode` | `'preview' \| 'silent'` | `'preview'`（桌面预览确认） |
| `paperName` | `'A0'`–`'A6'`、`'Legal'`、`'Letter'`、`'Tabloid'` | 使用源文档纸张 |
| `orientation` | `'portrait' \| 'landscape'` | 使用源文档方向 |
| `duplex` | `'none' \| 'long-edge' \| 'short-edge'` | 单面 |
| `grayscale` | `boolean` | 彩色 |
| `pageRanges` | `{ from: number; to: number }[]` | 全部页（1 起含两端） |
| `pageParity` | `'all' \| 'odd' \| 'even'` | 全部页 |
| `scaling` | `{ mode: 'fit' \| 'actual' \| 'shrink' }` 或 `{ mode: 'custom'; percent: number }` | 实际大小（`percent` 范围 10–200 整数） |

`DEFAULT_PRINT_LIMITS.maxPages` 默认为 `2000`。`parsePrintRequest(value, limits?)` 和 `parsePrintPayload(value, limits?)` 可分别指定 `maxCopies`、`maxPages`；后者校验原始模板页数。桌面客户端还会在筛选页码前检查实际排版页数。

预检常量：`MAX_SUBMIT_BYTES`（可提交 JSON 上限）与 `MAX_DIRECT_BYTES`（直接 HTML/PDF 编码前字节上限），默认协议单条消息上限 5 MiB；提交本地请求超时 120 秒。

## 任务模型 PrintJob 与状态

| `JobStatus`    | 终态 | 含义                                           |
| -------------- | ---- | ---------------------------------------------- |
| `'queued'`     | 否   | 已进入桌面队列等待处理                         |
| `'rendering'`  | 否   | 桌面端正在渲染模板                             |
| `'previewing'` | 否   | 等待操作员在桌面确认预览                       |
| `'submitting'` | 否   | 正在提交至操作系统打印队列                     |
| `'submitted'`  | 是   | 系统打印队列已接收（不代表物理出纸）           |
| `'canceled'`   | 是   | 提交前被取消，或系统报告取消                   |
| `'failed'`     | 是   | 处理失败，读取 `job.error` 与 `job.warnings`   |
| `'unknown'`    | 是   | 提交结果无法确认，核查设备队列后再决定是否重打 |

`PrintJob` 字段：`id`、`status`、`printerName`、`source`、`sequence`、`createdAt`、`updatedAt`、`warnings: string[]`、`error?: string`（不包含原始打印内容）。

## Print Studio 集成子入口 @printstack/bridge/studio

此子入口需同时安装 `@printstack/print-studio`（`^1.2.0` 或 `^2.0.0`）。

| 导出 | 签名 | 用途 |
| --- | --- | --- |
| `createPrintPlugin` | `(options: PrintPluginOptions) => PluginDefinition` | 为 `Designer` 注册 `desktop` 打印目标（支持 `defaultTarget: 'desktop'`） |
| `createPrintTarget` | `(options: PrintPluginOptions) => PrintTarget` | 为 `createPrinter({ printTargets })` 注册 `desktop` 打印目标 |

`PrintPluginOptions.client` 只要求实现 `PrintClient` 的 `print()`。导入 `@printstack/bridge/studio` 会自动通过模块声明合并为 `@printstack/print-studio` 的 `PrintTargetTypes` 注入 `desktop: { options: DesktopPrintOptions; result: PrintJob }`。

## 宿主注册 registerPrintClient()

自建非桌面打印宿主时，使用 `registerPrintClient(server, handlers)` 在 `@printstack/protocol` 的 `Server` 上一次性注册 `pairing` v1（`pairing.pair`，`negotiated` 访问级）与 `print` v1（`print.printers.list`、`print.jobs.submit/get/list/cancel`，`authenticated` 访问级）契约。

## 错误码参考

客户端同步与异步失败均抛出 `PrintClientError`（运行时全集导出为 `PRINT_CLIENT_ERROR_CODES`），提交失败在生成幂等键后附带 `error.idempotencyKey`。底层协议错误另提供 `error.protocolCode`；协议携带的 `retryable`、`retryAfterMs` 作为同名可选属性保留。未知协议码仍分类为 `INTERNAL_ERROR`。

| 错误码 | 说明与建议动作 |
| --- | --- |
| `CONNECT_FAILED` | 无法连接桌面 WebSocket 服务；检查客户端是否启动、端口与 TLS |
| `PAIRING_CODE_REQUIRED` / `PAIRING_INVALID` | 需输入配对码，或码格式错误/过期/超限 |
| `PAIRING_IN_PROGRESS` | 已有不同配对码的请求在途 |
| `AUTHENTICATION_REQUIRED` / `AUTHENTICATION_FAILED` / `ALREADY_AUTHENTICATED` | 未认证、凭据被拒或重复认证 |
| `PROTOCOL_MISMATCH` | 网页 SDK 与桌面端契约版本不匹配，需同步升级 |
| `INVALID_PARAMS` / `MESSAGE_TOO_LARGE` | 参数非法或超过消息字节上限 |
| `PRINTER_UNAVAILABLE` / `PRINTER_SELECTION_CANCELLED` | 目标打印机不可用或用户在桌面取消选择 |
| `QUEUE_FULL` / `SERVER_BUSY` / `CLIENT_OVERLOADED` | 队列或并发容量满载，稍后按幂等规范重试 |
| `IDEMPOTENCY_CONFLICT` | 同一 `idempotencyKey` 携带了不同的打印请求内容或参数 |
| `JOB_NOT_FOUND` / `JOB_NOT_CANCELLABLE` | 任务不存在，或已超出可取消阶段 |
| `REQUEST_TIMEOUT` / `CLOSED` / `NOT_CONNECTED` / `REQUEST_CANCELLED` | 超时、断线、未连接或调用被 AbortSignal 中止 |
| `HANDSHAKE_REQUIRED` / `INVALID_REQUEST` / `METHOD_NOT_FOUND` | 协议帧或握手状态违规 |
| `INTERNAL_ERROR` | 未预料异常或未知对端错误码；检查 `error.cause` 与桌面日志 |
