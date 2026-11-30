# Print Studio 桌面客户端

Print Studio 桌面客户端连接业务网页与本机打印机。它接收网页发送的打印任务，在本地渲染、预览并提交到系统打印队列，也可以直接选择模板文件发起打印。任务、打印配置和网页授权保存在本机。

## 功能

- **本地打印**：选择模板 JSON 和业务数据，预览排版后选择打印机、份数和打印参数。网页也可提交模板、HTML 或 PDF。
- **打印任务**：查看进行中任务和历史记录，调整等待中任务的顺序或参数，按任务状态暂停、取消、重试或重新打印。
- **打印机管理**：查看系统识别的打印机和驱动报告的状态，设置客户端默认打印机，提交测试页。
- **网页接入**：通过本地 WebSocket 与网页 SDK 通信，首次连接需要在客户端确认授权，也可启用一次性配对码。
- **运行管理**：查看诊断日志，配置连接、打印超时和主题；将窗口隐藏到系统托盘后可继续处理打印任务。

## 快速开始

Windows 安装包支持在安装向导中选择安装目录；客户端数据保存在用户数据目录。

开发环境建议使用 Node.js 24 和 `pnpm@12.6.0`。打包使用 `better-sqlite3` 自带的对应平台预编译模块。

在仓库根目录运行：

```bash
pnpm install
pnpm desktop
```

客户端启动后可直接打印本地模板，或供业务网页连接。开发模式下，主窗口及对话框的 Vue 组件和样式支持热更新；修改主进程、preload、打印渲染或工作区依赖包后，需重新运行开发命令。

### 打印本地模板

1. 在「打印机管理」中检查系统打印机，必要时设置客户端默认打印机。
2. 在「工作台」的「最近任务」中点击「快速打印」，选择模板 JSON 文件并输入数据 JSON 对象；没有数据时输入 `{}`。也可以将模板文件拖入「最近任务」区域。
3. 点击「下一步」，在打印窗口选择打印机并检查预览和参数，确认后提交。
4. 在「进行中任务」或「任务历史」中查看状态和详情。

模板可由 Print Studio 设计器创建。任务显示「已提交」表示系统队列已接收，不能证明已经出纸；结果未知时，请先检查系统队列和设备，再决定是否重试。

### 连接业务网页

1. 保持客户端运行，默认连接地址为 `ws://127.0.0.1:17890/v1`。
2. 网页使用 `@printstack/bridge` 连接客户端并发起打印。首次连接时，在客户端确认网页来源并授权。
3. 如在「连接设置」中选择「配对码」，先在客户端生成一次性配对码，由网页提交配对码后再确认授权。
4. 在「网页配对」中查看或撤销授权；清除网页凭据或撤销授权后需要重新配对。

接入代码、打印参数和错误处理见下方的[网页开发指南](#网页开发指南)。

## 使用说明

### 打印任务

「进行中任务」展示排队及执行中的任务。等待中的任务可以调整顺序、暂停或编辑打印参数；任务提交给系统前可以取消。已渲染的任务可预览保存的产物。

「任务历史」提供搜索、筛选、详情及执行记录。重试和重新打印会使用已保存的模板及数据创建新任务，原记录仍会保留。打印内容过期后，记录仍可查看，但不能再基于该内容重印。

客户端重启后会恢复排队和渲染中的任务；等待预览确认的任务会取消，中断提交的任务标记为结果未知，不会自动重打。默认保留最近 30 天、最多 10,000 条终态记录；仍保留的记录最多可使用 90 天内的打印内容。

### 连接与授权

默认使用本机回环地址。端口被占用时，可在「设置 → 连接设置」更换端口，或释放端口后重新连接。更改监听地址或端口后，网页也需要使用相同的 WebSocket 地址。

监听非本机地址前必须启用 TLS，证书需要覆盖连接地址并受到浏览器信任。允许的网页来源为 HTTPS，或本机回环地址的 HTTP；来源列表为空时，符合规则的网页仍需经过人工授权。更改连接配置会重启服务并断开现有连接。

授权允许该网页来源枚举打印机和提交任务；网页提供的账号仅用于提示，不验证网页的登录身份。网页默认将凭据保存在该来源的 `localStorage`，客户端保存凭据摘要。业务系统应自行控制页面访问并防范脚本注入。

### 设置与日志

「设置 → 常规」默认启用系统托盘，关闭窗口时默认询问。可选退出或取消，托盘开启时也可隐藏到托盘。改为「直接关闭」后，启用托盘时直接隐藏，否则退出。主动退出不受关闭行为设置影响。开机自启适用于 Windows 和 macOS 的打包版本；移动或重命名 Windows 便携版前，先关闭开机自启。移动完成后可重新开启。渲染超时默认 60 秒，提交超时默认 30 秒；渲染警告默认记录并继续打印。

「运行日志」支持按日期、分类和关键词查询及导出。诊断日志默认保存在用户数据目录的 `logs` 下。关闭「记录日志」时不可调整保留时间；自定义天数须输入 1–3650 的整数。

「设置 → 任务」可将任务历史保留时间设为 7 天、30 天或自定义天数，也可按结束时间手动清理（过去 1 小时、24 小时、7 天、30 天，或全部时间）。清理移除已结束任务的历史、执行记录和产物，保留防止同一提交被重复打印的去重记录，不影响未结束的任务。

「设置 → 重置」会清除客户端任务历史、设置、网页授权和诊断日志等数据，不会删除已导出的文件。请先完成或取消所有未结束的任务，再完整输入「重置所有数据」确认。默认清理完成后退出，不会重建数据库；勾选「重置后重新启动」才会立即按默认设置初始化。

## 数据与备份

| 内容                   | 存储位置            |
| ---------------------- | ------------------- |
| 客户端设置和连接配置   | `settings.sqlite`   |
| 网页授权记录           | `trust.sqlite`      |
| 任务、执行记录和事件   | `print-jobs.sqlite` |
| 任务内容快照及渲染产物 | `artifacts/`        |

所有版本（含 Windows 便携版）均将数据库和任务产物保存在 Electron 用户数据目录（`userData`）。数据库不存在时自动创建；任务数据库未加密。

升级或迁移前请退出客户端并备份这三个数据库和 `artifacts/`。首次启动 Windows 便携版时，如果用户数据目录没有客户端数据库或任务产物，则复制启动器旁的旧资料，不修改原件；已有数据则不覆盖、不合并。重置仅清理当前资料，不删除旧资料，也不会再次导入。安装版不会自动查找便携版启动器旁的数据。首次创建设置库时会从用户数据目录导入已有的 `preferences.json` 和 `connection.json`。

## 网页开发指南

网页通过 `@printstack/bridge` 与运行中的桌面客户端通信。SDK 负责连接、配对、认证和请求编码；打印由桌面客户端执行。下列示例使用 TypeScript，适用于浏览器页面。

### 安装与首次打印

在业务网页项目中安装 SDK（在本仓库的 workspace 内开发时也可使用该包）：

```bash
pnpm add @printstack/bridge
```

启动桌面客户端，并确保系统已安装可用打印机。在网页中创建客户端，连接并提交 HTML：

```ts
import { createPrintClient, PrintClientError } from '@printstack/bridge'

const client = createPrintClient({ account: '订单工作台' })

async function connect() {
  try {
    await client.connect()
  } catch (error) {
    if (
      !(error instanceof PrintClientError) ||
      error.code !== 'PAIRING_CODE_REQUIRED'
    ) {
      throw error
    }
    const code = window.prompt('请输入桌面客户端生成的六位配对码')
    if (code === null) throw error
    await client.pair(code)
  }
}

async function printOrder() {
  await connect()
  const job = await client.printHTML('<h1>订单示例</h1><p>打印内容</p>')
  const result = await client.jobs.wait(job.id, { timeoutMs: 60_000 })
  console.log('打印任务状态', result.status, result.error)
}

printOrder().catch(console.error)
```

首次配对时请在桌面客户端确认授权；配对码模式还需先在客户端生成配对码。默认是预览模式，需在桌面打印窗口确认或取消。`printHTML()` 返回已接收的任务快照，`jobs.wait()` 等待终态；二者均不保证实际出纸。等待超时不会取消任务，用户确认预览可能超过示例中的等待时间，可稍后使用任务 ID 查询。页面不再使用客户端时调用 `client.dispose()`。

### 创建客户端与连接

```ts
createPrintClient(options?: PrintClientOptions): PrintClient
```

| 配置 | 类型和默认值 | 说明 |
| --- | --- | --- |
| `url` | `string`，默认 `ws://127.0.0.1:17890/v1` | 桌面服务地址；启用 TLS 时使用 `wss:`。 |
| `account` | `string`，默认 `Web Print` | 桌面授权界面的账号提示，非空、最多 128 字符，不能含控制字符或双向控制符。 |
| `storage` | `Storage` 的 `getItem`、`setItem`、`removeItem`，默认浏览器 `localStorage` | 传入自定义存储；传 `null` 或存储不可用时凭据仅保存在实例内。 |
| `open` | `TransportOpener`，默认浏览器 WebSocket | 自定义传输打开器，返回的传输须提供 `bufferedBytes()`。 |
| `maxSendBufferBytes` | `number`，默认 10 MiB | 网页 SDK 的本地每连接发送缓冲上限，超限关闭连接。 |

凭据按网页来源、服务地址和账号区分。调用 `connect()` 或业务方法时按需连接；已有有效凭据时自动认证，否则发起配对。已就绪后连接意外中断会自动尝试重连，只恢复会话，不重发业务请求。

| 方法或属性 | 签名 / 返回值 | 说明 |
| --- | --- | --- |
| `connect` | `(): Promise<void>` | 建立连接并完成授权；已就绪时直接返回。 |
| `pair` | `(code: string): Promise<void>` | 使用六位数字配对码配对，之后仍需桌面确认；已就绪时直接返回。 |
| `state` | `PrintClientState` | 当前状态：`disconnected`、`connecting`、`authorization-required`、`ready` 或 `reconnecting`。 |
| `subscribe` | `(listener: (state: PrintClientState) => void): () => void` | 订阅后续状态变化，返回取消订阅函数；需要当前状态时读取 `state`。 |
| `disconnect` | `(): void` | 断开连接并停止重连；之后仍可再次连接。 |
| `dispose` | `(): void` | 断开并释放实例，之后不可再次使用。 |

配对码有效期为 120 秒，使用一次后失效；同一码累计输错五次后作废。重新生成会替换旧码。桌面拒绝授权或撤销已保存的授权后，需要重新授权。

### 提交打印

```ts
print(input: PrintInput): Promise<PrintJob>
printHTML(html: string, options?: SubmitOptions): Promise<PrintJob>
printPDF(pdf: ArrayBuffer | Blob | Uint8Array, options?: SubmitOptions): Promise<PrintJob>
```

`print` 恰好接收以下三种内容之一：`{ document, input }`、`{ html }` 或 `{ pdf }`。`document` 是 Print Studio 模板，须包含至少一个页面；`input` 是提供给模板的数据对象，没有数据时传 `{}`。直接提交 HTML 或 PDF 时无需 `input`。例如：

```ts
const response = await fetch('/templates/order.json')
if (!response.ok) throw new Error('无法读取打印模板')
const document = await response.json()
const job = await client.print({
  document,
  input: { orderNo: 'SO-001' },
  copies: 2,
  options: { mode: 'preview', paperName: 'A4' },
})
console.log(job.id, job.status)

const pdfResponse = await fetch('/documents/order.pdf')
if (!pdfResponse.ok) throw new Error('无法读取 PDF')
const pdfJob = await client.printPDF(await pdfResponse.blob(), {
  options: { mode: 'silent' },
})
console.log(pdfJob.id)
```

上例中的 URL 和模板数据字段需替换为业务系统实际值。静默打印不显示预览，但未指定打印机且配置的目标不可用时，桌面端可能要求选择设备。

三个提交方法均支持以下 `SubmitOptions`；`print` 将这些字段与内容放在同一个对象中：

| 字段 | 类型 / 默认值 | 说明 |
| --- | --- | --- |
| `copies` | `number`，默认 `1` | 正整数；桌面默认上限为 100。 |
| `printerId` | `string`，可省略 | 使用 `printers.list()` 返回的 `id`；不指定时由桌面按预览或静默设置选择。 |
| `idempotencyKey` | `string`，自动生成 | 1–128 字符；同一授权下，同键同请求返回原任务或收据，同键不同请求返回 `IDEMPOTENCY_CONFLICT`。 |
| `options` | `PrintSettings` | 打印执行参数，见下表。 |

`PrintSettings` 的字段均可省略，设备是否支持取决于系统和驱动：

| 字段 | 取值 | 省略时 |
| --- | --- | --- |
| `mode` | `preview`、`silent` | 预览并等待确认 |
| `paperName` | `A0`–`A6`、`Legal`、`Letter`、`Tabloid` | 使用源页面纸张 |
| `orientation` | `portrait`、`landscape` | 使用源页面方向 |
| `duplex` | `none`、`long-edge`、`short-edge` | 单面 |
| `grayscale` | `boolean` | 彩色 |
| `pageRanges` | `Array<{ from: number; to: number }>` | 所有页；页码从 1 开始且包含两端 |
| `pageParity` | `all`、`odd`、`even` | `all`，按原始页码筛选 |
| `scaling` | `{ mode: 'actual' | 'fit' | 'shrink' }`或`{ mode: 'custom', percent: number }` | 实际大小；自定义百分比为 10–200 的整数 |

例如，`options: { pageRanges: [{ from: 1, to: 5 }], pageParity: 'odd', scaling: { mode: 'fit' } }` 选择源文件的第 1、3、5 页。区间不能为空，范围和奇偶筛选必须匹配实际渲染页数。

完整协议消息默认上限为 5 MiB，包含请求信封；HTML 和 PDF 经 Base64 编码后计入消息大小。桌面默认最多接受 500 个模板页面，页面尺寸和设备能力还受系统及驱动限制。

### 打印机与任务

```ts
printers.list(): Promise<Printer[]>
jobs.get(id: string): Promise<PrintJob>
jobs.list(options?: { limit?: number; status?: JobStatus }): Promise<PrintJob[]>
jobs.cancel(id: string): Promise<PrintJob>
jobs.wait(id: string, options?: { intervalMs?: number; timeoutMs?: number; signal?: AbortSignal }): Promise<PrintJob>
```

`printers.list()` 返回的每个设备包含 `id`、`displayName`、`description`、`isDefault`，以及驱动提供时的 `options`。`id` 是提交时的 `printerId`；`isDefault` 表示识别出的系统默认打印机，不一定是客户端设置的默认项。

`jobs.list()` 按当前授权查询，`limit` 为 1–1000，`status` 使用下表状态。`jobs.get()` 和 `jobs.cancel()` 也只能访问当前授权的任务；只有提交系统前的任务可取消。`jobs.wait()` 默认每 500 毫秒轮询一次，60 秒超时；两个时间参数均为 1–2147483647 的整数。中止 `signal` 只停止等待，不取消打印任务。

```ts
const printers = await client.printers.list()
const printer = printers[0]
if (!printer) throw new Error('没有可用打印机')

const job = await client.printHTML('<p>测试页</p>', { printerId: printer.id })
const current = await client.jobs.get(job.id)
const recent = await client.jobs.list({ limit: 20 })
console.log(current.status, recent)
// 需要取消时，在任务提交系统前调用：await client.jobs.cancel(job.id)
```

`PrintJob` 不包含打印内容，其字段如下：

| 字段                     | 类型        | 含义                               |
| ------------------------ | ----------- | ---------------------------------- |
| `id`                     | `string`    | 任务 ID，用于查询和取消。          |
| `status`                 | `JobStatus` | 当前任务状态。                     |
| `printerName`、`source`  | `string`    | 系统队列名称和任务来源。           |
| `sequence`               | `number`    | 桌面队列分配的顺序编号。           |
| `createdAt`、`updatedAt` | `number`    | 创建和更新时间，Unix 毫秒时间戳。  |
| `warnings`               | `string[]`  | 处理期间的警告，无警告时为空数组。 |
| `error`                  | `string?`   | 宿主记录的错误说明。               |

| 状态         | 含义                                                   |
| ------------ | ------------------------------------------------------ |
| `queued`     | 已入队，等待执行。                                     |
| `rendering`  | 正在渲染打印内容。                                     |
| `previewing` | 等待桌面端确认预览。                                   |
| `submitting` | 正在提交系统队列。                                     |
| `submitted`  | 系统已接收，不代表实际出纸。                           |
| `canceled`   | 提交前取消，或系统报告取消。                           |
| `failed`     | 已知处理失败，可查看 `error`。                         |
| `unknown`    | 提交结果无法确认；检查设备和系统队列后再决定是否重打。 |

后四种状态是 `jobs.wait()` 的终态。当前 SDK 使用查询和轮询获取任务状态，不提供任务变更订阅。

### 错误与重试

SDK 方法失败时可通过 `PrintClientError` 的 `code`、`message` 判断原因；提交失败还可读取 `idempotencyKey`，原始错误保存在 `cause`。任务已入队后执行失败则通过任务的 `status` 和 `error` 表达。

| 错误码 | 常见原因和处理方式 |
| --- | --- |
| `CONNECT_FAILED` | 无法连接客户端；检查客户端是否运行、地址和端口是否一致，以及浏览器网络权限和证书。 |
| `AUTHENTICATION_REQUIRED`、`AUTHENTICATION_FAILED` | 缺少有效授权或桌面拒绝授权；重新连接并在桌面确认。 |
| `PAIRING_CODE_REQUIRED` | 桌面要求配对码；取得新码并调用 `pair(code)`。 |
| `PAIRING_INVALID` | 配对码格式错误、过期、已使用或尝试次数超限；重新生成后配对。 |
| `PRINTER_UNAVAILABLE`、`PRINTER_SELECTION_CANCELLED` | 目标不可用或用户取消选择；检查设备或重新选择。 |
| `INVALID_PARAMS`、`MESSAGE_TOO_LARGE` | 参数不合法或消息过大；修正输入后重新提交。 |
| `QUEUE_FULL` | 队列已满；稍后重试。 |
| `IDEMPOTENCY_CONFLICT` | 同一幂等键对应不同请求；新任务使用新键。 |
| `JOB_NOT_FOUND`、`JOB_NOT_CANCELLABLE` | 任务不存在或当前状态不允许取消；重新查询任务。 |
| `REQUEST_TIMEOUT`、`CLOSED` | 请求超时或连接关闭；提交可能已被接收，先用相同请求和幂等键恢复结果。 |
| `REQUEST_CANCELLED` | 请求或等待被取消；取消等待不等于取消任务。 |
| `PROTOCOL_MISMATCH` | 桌面与 SDK 的协议能力不匹配；检查版本。 |
| `SERVER_BUSY`、`CLIENT_OVERLOADED` | 服务端或客户端请求容量已满；稍后重试。 |
| `INTERNAL_ERROR` | 内部错误；查看桌面运行日志排查。 |

例如，提交超时后保留原始请求，用错误携带的键恢复，而不是直接发起新的打印：

```ts
const request = { html: '<p>订单 SO-001</p>' }
try {
  const job = await client.print(request)
  console.log(job.id)
} catch (error) {
  if (
    error instanceof PrintClientError &&
    error.code === 'REQUEST_TIMEOUT' &&
    error.idempotencyKey
  ) {
    // 连接恢复后由调用方决定何时执行；请求内容必须保持一致。
    const recovered = await client.print({
      ...request,
      idempotencyKey: error.idempotencyKey,
    })
    console.log(recovered.id, recovered.status)
  } else {
    throw error
  }
}
```

### 在 Print Studio 中使用

设计器可注册桌面打印目标，继续保留浏览器打印。调用方负责释放共享客户端：

```ts
import { createDesigner } from '@printstack/print-studio'
import { createPrintClient } from '@printstack/bridge'
import { createPrintPlugin } from '@printstack/bridge/studio'

const client = createPrintClient({ account: '订单工作台' })
const studio = createDesigner()
await studio.plugins.use(createPrintPlugin({ client }))
const job = await studio.print(
  { orderNo: 'SO-001' },
  {
    target: 'desktop',
    options: { mode: 'silent' },
  },
)
console.log(job.id)
```

此例需先在设计器中加载业务模板。可通过 `createPrintPlugin({ client, defaultTarget: 'desktop' })` 设置默认输出目标。无界面打印器可使用 `createPrintTarget({ client })`；详见 [Bridge SDK](../../packages/bridge/README.md)。

### WebSocket 协议

自行实现客户端时，连接 `/v1` 并协商 `print` 和 `pairing`（均为版本 1）。WebSocket 升级校验 `Host` 和 `Origin`；握手、认证、心跳、取消和消息信封见 [Print Protocol v1](../../packages/protocol/docs/protocol.md)。没有凭据时调用 `pairing.pair`，参数为 `{ account, code? }`，结果为 `{ token }`；随后调用 `session.authenticate`，参数为 `{ credentials: { token } }`。下列打印方法均需认证，结果直接放在成功响应的 `result` 中。

| 方法 | `params` | `result` |
| --- | --- | --- |
| `print.printers.list` | `{}` | `Printer[]` |
| `print.jobs.submit` | `{ copies, idempotencyKey, input?, printerId?, options?, document?, content? }` | `PrintJob` |
| `print.jobs.get` | `{ id }` | `PrintJob` |
| `print.jobs.list` | `{ limit?, status? }` | `PrintJob[]` |
| `print.jobs.cancel` | `{ id }` | `PrintJob` |

提交时 `document` 与 `content` 二选一；模板须提供 `input`，直接内容为 `{ type: 'html' | 'pdf', data: string }`，其中 `data` 是 UTF-8 HTML 或原始 PDF 字节的 Base64。底层协议请求为 `{ id, method, params }`，成功响应为 `{ id, ok: true, result }`，失败响应为 `{ id, ok: false, error: { code, message, ... } }`。

例如，建立 WebSocket 后先发送握手，声明本次需要的方法：

```json
{
  "id": "1",
  "method": "handshake",
  "params": {
    "protocol": [1],
    "extensions": { "print": 1, "pairing": 1 },
    "capabilities": {
      "methods": [
        "pairing.pair",
        "print.printers.list",
        "print.jobs.submit",
        "print.jobs.get"
      ],
      "events": []
    }
  }
}
```

确认响应的 `result` 中已协商所需扩展和方法后，没有凭据时发送配对请求：

```json
{
  "id": "2",
  "method": "pairing.pair",
  "params": { "account": "订单工作台" }
}
```

配对码模式须在 `params` 中加入 `"code":"123456"`，替换为实际配对码。桌面批准后响应的 `result` 为 `{ "token": "..." }`；保存该凭据，随后用它认证（已有凭据时可跳过配对）：

```json
{
  "id": "3",
  "method": "session.authenticate",
  "params": { "credentials": { "token": "替换为配对返回的令牌" } }
}
```

认证成功后可查询打印机：

```json
{ "id": "request-1", "method": "print.printers.list", "params": {} }
```

成功响应示例：

```json
{
  "id": "request-1",
  "ok": true,
  "result": [
    {
      "id": "Office Printer",
      "displayName": "Office Printer",
      "description": "",
      "isDefault": true
    }
  ]
}
```

`id` 是连接内请求关联 ID，与打印任务 ID 和幂等键不同；每次请求必须使用未使用过的 ID。连接需要处理协议心跳及断线，扩展当前未声明任务推送事件；自行实现客户端应通过查询获取状态。

## 开发与验证

以下命令均在仓库根目录执行：

| 命令 | 用途 |
| --- | --- |
| `pnpm desktop` 或 `pnpm desktop:dev` | 构建依赖和客户端，启动开发环境 |
| `pnpm desktop:build` | 构建依赖并生成当前平台发行包；Windows 安装器命名为 `Print Studio Setup <版本>.exe`，位于 `dist/desktop-release/` |
| `pnpm desktop:start` | 启动已构建的客户端 |
| `pnpm desktop:dist` | 与 `pnpm desktop:build` 等价 |
| `pnpm --filter @printstack/desktop dist:portable` | 生成 Windows 单文件便携版；须先构建依赖 |
| `pnpm desktop:smoke` | 构建并执行 Electron 冒烟检查 |
| `node apps/desktop/scripts/smoke-portable.mjs` | 在 Windows 检查便携版在独立用户数据目录建库和读取设置，须先打包便携版 |
| `pnpm test apps/desktop/src/tests` | 运行客户端测试，可进一步指定测试文件 |
| `pnpm --filter @printstack/desktop typecheck` | 检查客户端类型 |

客户端基于 Electron、Vue 3 和 TypeScript。`src/main/` 负责连接、存储、队列和系统打印，`src/preload/` 提供受限的宿主接口，`src/renderer/` 实现工作区和打印界面，`src/shared/` 保存跨进程契约。开发约束和扩展方式见 [AGENTS.md](AGENTS.md)。

开发模式可打开独立的开发者工具窗口；打包后可通过环境变量 `PRINT_STUDIO_DEVELOPER=1` 启用。
