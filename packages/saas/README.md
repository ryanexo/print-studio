# @printstack/saas

SaaS 插件会注册包内语言资源，并在插件卸载时释放自己的注册；多个实例共用时，剩余插件的注册仍然生效。语言由 `@printstack/print-studio` 的全局 `setLocale()` 设置。

Print Studio 的可选 SaaS 插件。安装此包和兼容版本的 `@printstack/print-studio`：

```sh
pnpm add @printstack/print-studio @printstack/saas
```

插件提供远程工作区、模板库、服务端导出和偏好设置，不提供登录界面。已有后端时，从[最小接入方式](#2-最小接入方式)开始；需要实现后端时，按[后端接口契约](#5-后端接口契约)选择要启用的接口。验证参考后端见[本地运行和测试](#7-本地运行和测试)。

## 1. 功能分层

SaaS 功能分为三层：

| 层 | 代码 | 职责 |
| --- | --- | --- |
| HTTP 客户端 | `client.ts` | 将 REST 接口转换为 `SaasClient` 方法，处理认证凭据、请求头、错误和路径配置 |
| 集成入口 | `integration.ts` | 创建客户端、发现服务能力、认证、预加载工作区和偏好设置 |
| 设计器插件 | `plugin.ts` | 将工作区持久化、模板库、导出命令、退出命令接入设计器插件系统 |

`types.ts` 定义客户端方法与业务记录类型；HTTP 契约见第 5 章。新增能力时，先判断它属于 HTTP 客户端方法、插件能力还是应用启动逻辑，再在对应层扩展。

核心约束：

- 通过 `PluginDefinition`、命令、模板库和事件机制接入设计器，不在组件中直接修改 store。
- 工作区数据的唯一来源仍然是设计器文档 store；SaaS 插件只负责加载、保存和冲突处理。
- 异常交给 `ctx.errors.capture(...)` 统一处理。不要在服务层捕获后静默吞掉错误。
- 插件卸载必须撤销命令、模板提供者、监听器、定时器和未完成的导出任务。

## 2. 最小接入方式

### 2.1 使用默认 HTTP 客户端

先由宿主完成登录，再在宿主页面放置一个有明确高度的容器：

```html
<div id="designer" style="height: 80vh"></div>
```

容器插入 DOM 后，运行以下浏览器端代码。默认从同源 `/api/*` 读取配置和会话；如果代理将接口暴露为 `/api-service/api/*`，设置 `baseUrl: '/api-service'`。

```ts
import { createDesigner } from '@printstack/print-studio'
import { createSaasClient } from '@printstack/saas'

const client = createSaasClient()
const prepared = await client.prepare({
  authenticate: true,
  discoverFeatures: true,
})
const studio = createDesigner(prepared.designerOptions)

function disposeDesigner(): void {
  studio.dispose()
  prepared.dispose()
}

try {
  await studio.mount({ el: '#designer', plugins: [prepared.plugin] })
} catch (error) {
  disposeDesigner()
  throw error
}

// 宿主页面卸载时调用 disposeDesigner()。
```

挂载后可修改文档并调用 `await studio.document.save()`，刷新后确认远程工作区已恢复。若启用了模板或导出，可再打开模板库、执行 HTML 或 PDF 导出，确认对应接口可用。

`prepare()` 会按配置执行以下流程：

1. 可选调用 `GET /api/config`，读取服务端功能开关。
2. 显式设置 `authenticate: true` 时调用 `GET /api/session`。
3. 并行加载已启用的工作区（`GET /api/workspace`）和偏好设置（`GET /api/preferences`）。
4. 返回设计器选项和一个待安装的 SaaS 插件。

也可用以下方式在挂载过程中加载远程工作区，不需要准备对象。两种接入方式择一：

```ts
import { createDesigner } from '@printstack/print-studio'
import { createSaasClient } from '@printstack/saas'

const studio = createDesigner({ persistPreferences: false, storage: false })
const client = createSaasClient()
await studio.mount({
  el: '#designer',
  setup({ use }) {
    return use(client, {
      authenticate: true,
      awaitWorkspace: true,
      discoverFeatures: true,
    })
  },
})
```

### 2.2 直接安装插件

如果已有 `studio` 实例，可直接安装插件。以下示例假设宿主已登录且无需发现服务端能力：

```ts
const client = createSaasClient()
await studio.use(
  client.createPlugin({
    exports: true,
    logout: true,
    preferences: true,
    templates: true,
    workspace: true,
  }),
)
```

启用 `workspace` 后，插件默认读取远程工作区。只有在宿主已将远程文档加载进设计器时，才应传入对应的 `initialRevision` 和 `initialSnapshot` 来跳过这个请求。

## 3. 功能开关与生命周期

`SaasPluginOptions` 支持以下选项：

| 选项 | 默认行为 | 作用 |
| --- | --- | --- |
| `workspace` | 默认开启；启用 `discoverFeatures` 时采用服务端开关 | 加载和保存远程工作区；关闭后不替换本地持久化策略 |
| `templates` | 同 `workspace` | 注册 SaaS 模板库来源 `saas` |
| `exports` | 同 `workspace` | 接管 `export.html` 和 `export.pdf` 命令，提交服务端导出任务 |
| `preferences` | 工作区开启时默认开启 | 将偏好设置读写映射到服务端 |
| `logout` | 默认关闭 | 注册 `saas.logout` 命令 |
| `saveDelayMs` | 800 ms | 文档变更后的自动保存延迟 |
| `authenticate` | 默认关闭 | 启动时调用 `getSession()`；不执行登录 |
| `discoverFeatures` | 默认关闭 | 调用 `getConfig()`；显式设置的功能开关优先 |
| `awaitWorkspace` | 默认关闭 | 直接安装插件时等待工作区加载完成；`prepare()` 已预加载，不接受此选项 |
| `onError` | 未设置 | 接管偏好写入失败；未设置时交给 `ctx.errors` |
| `initialRevision` | 0 | 已知工作区版本，仅用于直接安装 |
| `initialSnapshot` | 无 | 已加载文档的基线快照，仅用于直接安装 |

必须先卸载安装的插件或调用 `studio.dispose()`，再调用 `prepared.dispose()`；插件仍处于安装状态时，销毁准备对象会抛错。

准备后的插件可以禁用并重新启用；偏好写入仅在插件成功启用后生效。重新启用时会等待此前已开始的工作区保存完成，再读取当前远端工作区；如果本地与远端文档不同，插件报告冲突并保留本地文档，宿主需要先处理冲突。显式调用 `prepared.dispose()` 后不能再次启用。

## 4. 前端功能扩展

### 4.1 扩展或替换 HTTP 客户端

`createSaasClient()` 支持替换任意 `SaasClient` 方法。未替换的方法继续使用默认 HTTP 实现：

```ts
const client = createSaasClient({
  api: {
    async getSession() {
      return { user: currentUser }
    },
    async getWorkspace() {
      return workspaceStore.load()
    },
    async saveWorkspace(revision, document) {
      return workspaceStore.save(revision, document)
    },
  },
})
```

替换方法必须遵守 `types.ts` 中的输入输出类型；各方法与默认 HTTP 接口的对应关系见 5.3 的映射表。这样可以在不修改 `plugin.ts` 的情况下接入 GraphQL、RPC、桌面端桥接层或内存测试替身。

### 4.2 配置请求地址、认证和请求头

```ts
const client = createSaasClient({
  baseUrl: 'https://saas.example.com',
  credentials: 'include',
  async headers() {
    const token = await getAccessToken()
    return { Authorization: `Bearer ${token}` }
  },
  paths: {
    session: '/v2/session',
    workspace: '/v2/workspace',
  },
  hooks: {
    async onUnauthorized() {
      await handleUnauthorized()
    },
    async onLogout() {
      await clearLocalAuth()
    },
  },
})
```

`headers` 可以是静态对象，也可以是返回 `HeadersInit` 的函数。每次请求都会重新解析函数，因此适合短期令牌。`onUnauthorized` 只对状态码 `401` 生效；`onLogout` 在 `client.logout()` 成功后触发。

### 4.3 增加新的 SaaS 前端能力

推荐按以下顺序扩展：

1. 在 `types.ts` 增加领域记录类型和 `SaasClient` 方法。
2. 在 `client.ts` 增加默认 HTTP 实现。
3. 在 `plugin.ts` 中通过命令、模板库、偏好存储或插件上下文注册能力。
4. 在 `integration.ts` 中补充准备阶段需要的预加载逻辑。
5. 应用启动和未授权跳转由宿主应用处理，不把业务逻辑放进登录页。
6. 在 `__tests__` 中增加客户端替身和插件生命周期测试。

不要在 Vue 组件中直接调用 `fetch`、直接访问 SaaS 数据库或直接修改编辑器 store。组件应调用已经注册的命令或通过编辑器上下文使用公开能力。

### 4.4 工作区保存模型

工作区采用乐观并发版本号：

- 首次保存使用 `revision: 0`。
- 成功后服务端返回递增后的 `revision`。
- 后续保存必须携带最近一次成功返回的版本号。
- 版本不匹配时服务端返回 `409`，插件将其标记为冲突并停止继续自动保存。

插件会合并连续文档变更，在 `saveDelayMs` 到期后保存；保存期间的并发保存会串行等待。用户执行 `file.save` 或 `document.save` 时会立即保存并显示成功提示。

如果远程加载期间本地文档已经发生变化，插件保留本地编辑并上报 `saas.conflict`。自动保存遇到 HTTP `409` 时，首次上报的是带冲突文案的 `saas.save-failed`；此后手动保存会报告 `saas.conflict`。宿主应先让用户处理本地与远程版本，再重新接入工作区。

### 4.5 服务端导出模型

导出命令执行以下流程：

1. 调用 `submitExport()` 创建任务。
2. 每 500 ms 轮询 `getExport()`。
3. 任务完成后调用 `downloadExport()` 下载文件。
4. 将文件交给 `ctx.output.download()`。
5. 用户取消或插件卸载时通过 `cancelExport()` 取消任务。

导出任务状态是 `queued`、`running`、`completed`、`failed` 或 `cancelled`。任务返回 `failed` 或 `cancelled` 且本地未取消时，使用服务端返回的 `error`（如有）生成 `saas.export-failed` 异常。

## 5. 后端接口契约

本章说明后端需要实现的全部接口：路径、请求/响应字段、状态码和前端调用时机。默认 HTTP 客户端 `createSaasHttpClient()`（`client.ts`）严格按本章契约发请求；各 `SaasClient` 方法与接口的对应关系见 5.3。参考实现位于 `apps/saas-server/`。

### 5.1 传输与对接约定

前端如何发请求：

- 所有接口挂载在 `baseUrl`（默认为空，即同源）+ 固定路径下；路径可通过 `paths` 选项逐项覆盖（见 4.2）。
- 携带请求体的调用发送 UTF-8 JSON 和 `Content-Type: application/json`。需要读取的响应体为 JSON，导出文件下载除外。
- 每次请求合并宿主通过 `headers` 注入的请求头（如 `Authorization`）；未指定 `Accept` 时，JSON 接口用 `application/json`，文件下载用 `*/*`。
- Cookie 凭据默认 `credentials: 'include'`。使用 Cookie 会话时会话 Cookie 必须为 HttpOnly；参考后端使用名为 `printer_session`、`SameSite=Strict`、7 天有效期的 Cookie。
- 自定义 `fetcher` 可整体替换传输层，用于 SSR 代理或测试替身。

部署形态二选一：

- **同源部署（推荐）**：前端与接口同源，或由反向代理把 `baseUrl` 指到同源路径（如 `/api-service`）。参考后端对非 GET 请求校验 `Origin` / `Sec-Fetch-Site`，跨站 mutation 返回 `403`，同源部署无需额外配置。
- **跨域部署**：后端需允许宿主 Origin，并响应浏览器发出的 CORS 预检（例如 JSON `PUT`、`DELETE` 或带 `Authorization` 的请求）。使用 Cookie 时还需允许凭据并采用适用的 Cookie 策略；此时不能照搬参考后端的同源校验，CSRF 防护由后端自行实现。

通用响应约定：

- 成功返回任意 2xx；客户端解析 JSON 响应体，忽略响应体的接口和文件下载除外。
- 失败返回非 2xx，响应体统一为 `{ "error": "人类可读描述" }`。客户端将其包装为携带 `status` 的 `SaasHttpError` 进入统一错误出口（见 5.6）。
- 时间戳字段（`createdAt`、`updatedAt`、`expiresAt`）为 Unix 毫秒数。
- `revision` 为安全整数版本号；模板创建后为 `1`；工作区首次保存请求传 `0`，成功后返回 `1`（见各接口明细）。

最小对接清单（按启用的功能）：

| 功能 | 必需接口 |
| --- | --- |
| 工作区（默认开启） | `GET` / `PUT` `{workspace}`；偏好设置默认跟随工作区，还需 `GET {preferences}` 和 `PUT {preferences}/:key` |
| 模板 | `GET` / `POST` `{templates}`，`GET` / `PUT` / `DELETE` `{templates}/:id` |
| 导出 | `POST` `{exports}`，`GET` / `DELETE` `{exports}/:id`，`GET` `{exports}/:id/file` |
| 能力发现 | `GET` `{config}`：仅 `discoverFeatures: true` 时被调用，推荐实现以支持服务端开关 |
| 会话 | `GET` `{session}`：仅 `authenticate: true` 时调用；`DELETE` `{session}`：`logout: true` 或宿主调用 `client.logout()` 时 |

### 5.2 数据模型

**打印文档 `document`**：即 `@printstack/print-studio` 的 `PrintDocument`。后端至少校验以下字段（参考实现即如此），其余字段按不透明 JSON 存储：

| 字段 | 类型 | 要求 |
| --- | --- | --- |
| `name` | `string` | 必填 |
| `pages` | `array` | 非空数组 |
| `parserVersion` | `string` | 必须等于当前解析器版本 `1.0.0`；请求未携带时服务端补齐默认值 |

校验失败返回 `400`。

**工作区记录**（`SaasWorkspaceRecord`）：

| 字段        | 类型            | 说明                      |
| ----------- | --------------- | ------------------------- |
| `document`  | `PrintDocument` | 当前文档                  |
| `revision`  | `number`        | 当前版本号                |
| `updatedAt` | `number`        | 最近保存时间（Unix 毫秒） |

工作区保存结果（`SaasWorkspaceSave`）：`{ revision, updatedAt }`，`revision` 为递增后的版本号。

**模板记录**（`SaasTemplateRecord`）：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | `string` | 服务端生成的唯一 ID |
| `name` | `string` | 模板名，取自 `document.name` |
| `revision` | `number` | 乐观锁版本号：创建为 `1`，每次更新 `+1` |
| `createdAt` / `updatedAt` | `number` | Unix 毫秒 |
| `document` | `PrintDocument`（可选） | 模板正文。列表接口可省略；单项接口必须返回，否则前端打开模板时报 `saas.template-missing` |

列表省略 `document` 时，前端在用户打开模板时通过单项 GET 惰性加载正文。

**导出任务**（`SaasExportJob`）：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | `string` | 任务 ID |
| `status` | `string` | `queued` / `running` / `completed` / `failed` / `cancelled` |
| `format` | `'html' \| 'pdf'` | 导出格式 |
| `warnings` | `string[]` | 数据绑定告警，可为空数组，成功后展示给用户 |
| `error` | `string`（可选） | `failed` 时的失败原因，会展示给用户 |
| `createdAt` / `updatedAt` / `expiresAt` | `number` | Unix 毫秒；`expiresAt` 后结果文件不可下载 |

**服务配置**（`GET {config}` 响应，`SaasConfiguration`）：`{ mode: 'saas', features: { workspace, templates, exports } }`。`discoverFeatures` 模式下前端校验 `mode === 'saas'`，否则启动失败；未显式指定的能力由 `features` 决定；为 `false` 时不注册对应命令或模板来源。

**会话**（`GET {session}` 响应，`SaasSession`）：`{ user: unknown }`。`user` 结构由宿主定义，前端不解释其内容。

### 5.3 `SaasClient` 方法与接口映射

`SaasClient`（`types.ts`）是插件所依赖的客户端接口。后端按本表实现接口即可接入对应前端功能：

| 方法签名 | HTTP 调用 | 前端调用时机 |
| --- | --- | --- |
| `getConfig(): Promise<SaasConfiguration>` | `GET {config}` | `prepare({ discoverFeatures: true })` 或插件 `discoverFeatures: true` |
| `getSession(): Promise<SaasSession>` | `GET {session}` | `authenticate: true` 时的会话检查 |
| `logout(): Promise<void>` | `DELETE {session}` | `saas.logout` 命令（先保存工作区）或宿主调用 `client.logout()` |
| `getWorkspace(): Promise<null \| SaasWorkspaceRecord>` | `GET {workspace}` | `prepare()` 及插件安装时加载工作区；插件重新启用时 |
| `saveWorkspace(revision: number, document: PrintDocument): Promise<SaasWorkspaceSave>` | `PUT {workspace}` | 文档变更后防抖保存（默认 800ms）；`file.save` / `document.save` 命令立即保存 |
| `getPreferences(): Promise<Record<string, string>>` | `GET {preferences}` | `prepare()` 及插件安装时 |
| `setPreference(key: string, value: string): Promise<void>` | `PUT {preferences}/:key` | 偏好变化，按 key 串行写入，失败回滚本地值并上报 |
| `listTemplates(): Promise<SaasTemplateRecord[]>` | `GET {templates}` | 打开模板库面板 |
| `getTemplate(id: string): Promise<SaasTemplateRecord>` | `GET {templates}/:id` | 用户打开模板（正文惰性加载） |
| `createTemplate(document: PrintDocument): Promise<SaasTemplateRecord>` | `POST {templates}` | 模板库保存新模板 |
| `updateTemplate(id: string, revision: number, document: PrintDocument): Promise<SaasTemplateRecord>` | `PUT {templates}/:id` | 模板库更新模板 |
| `deleteTemplate(id: string, revision: number): Promise<void>` | `DELETE {templates}/:id` | 模板库删除模板 |
| `submitExport(format: 'html' \| 'pdf', document: PrintDocument, input?: Record<string, unknown>): Promise<SaasExportJob>` | `POST {exports}` | 执行 `export.html` / `export.pdf` 命令 |
| `getExport(id: string): Promise<SaasExportJob>` | `GET {exports}/:id` | 提交后每 500ms 轮询直到任务结束 |
| `downloadExport(id: string): Promise<Blob>` | `GET {exports}/:id/file` | 任务 `completed` 后下载 |
| `cancelExport(id: string): Promise<void>` | `DELETE {exports}/:id` | 用户取消导出或插件卸载时中止任务 |

路径占位符对应 `SaasPaths` 默认值：`{config}` = `/api/config`、`{session}` = `/api/session`、`{workspace}` = `/api/workspace`、`{preferences}` = `/api/preferences`、`{templates}` = `/api/templates`、`{exports}` = `/api/exports`。

### 5.4 接口明细

#### 配置与会话

`GET {config}` — 服务能力发现，无需认证。

响应 `200`：

```json
{
  "mode": "saas",
  "features": { "workspace": true, "templates": true, "exports": true }
}
```

`GET {session}` — 会话检查。响应 `200`：

```json
{ "user": { "id": "u-1", "name": "alice" } }
```

无有效会话返回 `401`。

`DELETE {session}` — 退出登录。响应 `200`，响应体被客户端忽略（参考后端返回 `{ "ok": true }` 并清除会话 Cookie）。无有效会话返回 `401`。

> `POST {session}`（登录）不是前端客户端契约的一部分：`@printstack/saas` 不提供登录页面，也不会调用该接口。使用参考后端时，宿主登录表单向 `POST /api/session` 提交 `{ tenant, login, password }`，成功响应会设置会话 Cookie。使用自定义后端时，由宿主选择 Cookie 或通过 `headers` 注入令牌。

#### 工作区（乐观并发）

`GET {workspace}`。响应 `200`，从未保存过时 `workspace` 为 `null`：

```json
{ "workspace": null }
```

已有工作区时：

```json
{
  "workspace": {
    "document": {
      "name": "demo",
      "parserVersion": "1.0.0",
      "pages": [{ "...": "页面与元素" }]
    },
    "revision": 3,
    "updatedAt": 1737000000000
  }
}
```

`PUT {workspace}` — 保存。请求体：

```json
{
  "revision": 3,
  "document": { "...": "完整 PrintDocument" }
}
```

`revision` 为客户端已知版本号：首次保存为 `0`，之后为最近一次保存响应返回的值。响应 `200`：

```json
{ "revision": 4, "updatedAt": 1737000001000 }
```

`revision` 与服务端不一致返回 `409`；自动保存收到此响应后停止重试，冲突处理见 4.4。`document` 校验失败或 `parserVersion` 不支持返回 `400`。

#### 偏好设置

`GET {preferences}`。响应 `200`：

```json
{ "preferences": { "example.key": "value" } }
```

`PUT {preferences}/:key` — 写入单个偏好，key 经 `encodeURIComponent` 编码。请求体：

```json
{ "value": "value" }
```

`value` 必须为字符串。响应 `200`，响应体被客户端忽略（参考后端返回 `{ "ok": true }`）。参考后端的路径匹配只接受 `[a-zA-Z0-9._:-]`；默认客户端会编码冒号，因此对接参考后端时 key 请使用字母、数字、点、下划线和连字符。参考后端将 `value` 限制为不超过 100000 个 UTF-16 码元；自定义后端可自行放宽。

#### 模板

`GET {templates}` — 列表，可只返回元数据（省略 `document`）。响应 `200`：

```json
{
  "templates": [
    {
      "id": "7c9e6679-7425-40de-944b-e07fc1f90ae7",
      "name": "快递面单",
      "revision": 2,
      "createdAt": 1737000000000,
      "updatedAt": 1737000100000
    }
  ]
}
```

`POST {templates}` — 创建，版本号从 `1` 开始。请求体：

```json
{ "document": { "...": "完整 PrintDocument" } }
```

响应 `201`：`{ "template": { "...": "完整模板记录，含 document" } }`。文档无效返回 `400`。

`GET {templates}/:id` — 单项，必须包含 `document`。响应 `200`：`{ "template": { "...": "完整模板记录" } }`。不存在或不属于当前用户返回 `404`。

`PUT {templates}/:id` — 更新，携带当前版本号。请求体：

```json
{ "revision": 2, "document": { "...": "完整 PrintDocument" } }
```

响应 `200`：`{ "template": { "...": "revision 递增后的模板记录" } }`。版本不匹配返回 `409`；不存在返回 `404`。

`DELETE {templates}/:id` — 删除，携带当前版本号。请求体：

```json
{ "revision": 2 }
```

响应 `200`，响应体被客户端忽略。版本不匹配返回 `409`；不存在返回 `404`。

注意：这是一个带 JSON 请求体的 `DELETE` 请求。自定义后端或中间代理必须保留 DELETE 请求体（部分代理会剥离），否则无法校验版本号。

#### 导出任务

`POST {exports}` — 创建任务。请求体：

```json
{
  "format": "pdf",
  "document": { "...": "完整 PrintDocument" },
  "input": { "orderNo": "SO-001" }
}
```

- `format` 仅允许 `html` / `pdf`，其他值返回 `400`。
- `input` 为打印数据（渲染模板时注入的业务数据）；参考后端接收 JSON 对象，拒绝 `null`、数组及其他非对象值；通过导出命令调用时前端始终携带（未提供输入时为文档示例数据），直接调用客户端方法时 `input` 可省略。
- 响应 `202`（客户端只要求 2xx）：`{ "job": { "...": "status 为 queued 的任务记录" } }`。

`GET {exports}/:id` — 查询任务。响应 `200`：`{ "job": { "...": "任务记录" } }`。前端每隔 500 ms 轮询，直到 `status` 离开 `queued` / `running`。参考后端对不存在、不属于当前用户或已过期的任务返回 `404`。

`GET {exports}/:id/file` — 下载结果。`completed` 时响应 `200` 文件流：PDF 为 `application/pdf`，HTML 为 `text/html`，建议附带 `Content-Disposition: attachment`。任务存在但结果未就绪时返回 `409`；任务不存在、不属于当前用户或已过期时，参考后端返回 `404`。

`DELETE {exports}/:id` — 取消任务。`queued` / `running` 的任务应停止并置为 `cancelled`；已结束任务可直接返回当前状态。响应 `200`，响应体被客户端忽略。任务不存在返回 `404`。

状态流转要求：`queued → running → completed | failed`；`queued | running → cancelled`（取消）。`failed` 时必须填写 `error`（用户可见）。结果须在 `expiresAt` 前可下载。参考实现还支持服务重启后将 `running` 任务恢复为 `queued` 续跑，属可选能力。

#### 多租户与数据隔离

工作区、偏好、模板、导出任务及导出文件必须按会话解析出的租户和用户隔离：任何用户不能读取或写入其他租户/用户的数据。资源不存在或归属不符时统一返回 `404`，不区分“不存在”与“无权访问”。前端记录不携带租户信息，租户身份完全由会话决定。

### 5.5 认证方式

前端不管理凭据，由宿主在创建客户端时选择：

- **Cookie 会话（默认）**：宿主完成登录后，接口凭 HttpOnly Cookie 认证（客户端默认 `credentials: 'include'`）。参考后端即此方式。
- **令牌认证**：宿主通过 `headers` 注入令牌，可为静态对象或每次请求重新解析的函数（适合短期令牌）：

```ts
createSaasClient({
  headers() {
    return { Authorization: `Bearer ${getAccessToken()}` }
  },
})
```

无论哪种方式，会话失效时接口返回 `401`，客户端调用 `hooks.onUnauthorized(error)`（若配置）；回调正常结束后重新抛出原异常。默认 HTTP 实现抛出 `SaasHttpError`。宿主自行决定重新认证或跳转登录。

### 5.6 错误语义与前端行为

| 状态码 | 含义 | 前端行为 |
| --- | --- | --- |
| `400` | 请求无效：JSON 解析失败、文档无效、`parserVersion` 不支持、revision 非法、导出 format 不支持、偏好值非法 | 包装为 `SaasHttpError` 进入错误出口 |
| `401` | 未认证或会话失效 | 触发 `hooks.onUnauthorized`（若配置）后抛出；自动保存停止；重新认证后需重新接入工作区 |
| `403` | 跨站请求或 Origin 不匹配（参考后端的 CSRF 防护） | 进入错误出口 |
| `404` | 资源不存在或不属于当前用户 | 进入错误出口 |
| `409` | 工作区/模板版本冲突；导出文件未就绪 | 保存冲突：停止自动保存，处理见 4.4；导出未就绪：进入错误出口 |
| `413` | 请求体超限（参考后端为 10MB） | 进入错误出口 |
| `429` | 登录失败过多（参考后端：同一地址 60 秒内失败 10 次） | 进入错误出口 |
| `5xx` / 网络错误 | 服务端错误或请求失败 | 自动保存按 1 s 起步、最长 30 s 的退避重新调度（另计防抖延迟）；其余进入错误出口 |

补充语义：

- 错误响应体统一为 `{ "error": "描述" }`；客户端取 `error` 作为异常消息，非 JSON 响应体回退为 `SaaS request failed: <status>`。
- 上述停止与重试行为针对自动保存；手动保存失败会把错误交给命令层处理。
- 导出任务 `failed` 不产生 HTTP 错误：前端按任务状态生成 `saas.export-failed` 异常，`detail` 取 `job.error`。

## 6. 如何替换当前测试后端

有三种推荐方式，按开发目标选择。

### 6.1 只替换前端请求层：内存 API

以下内存适配器仅启用工作区，便于在不启动后端时验证接入和版本冲突：

```ts
import type { PrintDocument } from '@printstack/print-studio'
import type { SaasClient } from '@printstack/saas'

import { SaasHttpError } from '@printstack/saas'

export function createMemorySaasApi(): Pick<
  SaasClient,
  'getConfig' | 'getSession' | 'getWorkspace' | 'saveWorkspace'
> {
  let revision = 0
  let document: PrintDocument | null = null
  let updatedAt = 0

  return {
    async getConfig() {
      return {
        features: { exports: false, templates: false, workspace: true },
        mode: 'saas',
      }
    },
    async getSession() {
      return { user: { id: 'memory-user' } }
    },
    async getWorkspace() {
      return document
        ? { document: structuredClone(document), revision, updatedAt }
        : null
    },
    async saveWorkspace(nextRevision, nextDocument) {
      if (nextRevision !== revision) {
        throw new SaasHttpError(409, '工作区版本已变更')
      }
      document = structuredClone(nextDocument)
      revision += 1
      updatedAt = Date.now()
      return { revision, updatedAt }
    },
  }
}
```

在 2.1 的示例中改用 `createSaasClient({ api: createMemorySaasApi() })`，并在 `prepare()` 的选项中加入 `preferences: false`，即可在不发出 HTTP 请求的情况下挂载。该替身只模拟单用户工作区，刷新页面后数据会丢失。

### 6.2 替换为另一种远程协议

保留 `SaasClient` 作为适配层，在 `api` 中注入实现：

```ts
const client = createSaasClient({
  api: createGraphqlSaasApi({ endpoint: '/graphql' }),
})
```

GraphQL、RPC 或桌面桥接层仍应返回 `SaasClient` 约定的记录、版本号和错误状态。插件层不应感知传输协议。

### 6.3 替换当前 Node 测试后端

当前参考后端的启动入口：

- `apps/saas-server/src/index.ts`：读取环境变量并装配服务。
- `apps/saas-server/src/domain/types.ts`：存储、渲染器和任务处理契约。
- `apps/saas-server/src/storage/sqlite.ts`：SQLite 表结构、认证、租户隔离、版本控制和任务存储。
- `apps/saas-server/src/transport/http.ts`：静态资源、认证及路由调度；`handlers` 可注入已认证的 API 处理器，返回 `false` 时继续匹配。
- `apps/saas-server/src/transport/routes/`：工作区、偏好、模板和导出路由。
- `apps/saas-server/src/application/jobs.ts`：导出任务队列、取消和恢复。
- `apps/saas-server/src/infrastructure/renderer.ts`：使用 Playwright 加载 `dist/server-render` 并调用浏览器渲染。
- `apps/saas-server/src/user.ts`：创建测试用户。

如果要替换整个测试后端，建议保留 `SaasClient` 契约和 `tests/saas.server.check.mjs` 的行为断言，只替换测试启动脚本或 HTTP 服务实现。至少必须验证：

1. 未认证请求返回 `401`。
2. 租户和用户之间不能读取彼此的工作区、模板、偏好和导出文件。
3. 旧版本保存返回 `409`。
4. 不支持的文档版本返回 `400`。
5. 导出任务可以从创建到完成，并能下载正确格式的文件。
6. 跨站 mutation 请求返回 `403`。
7. 静态资源正常返回。

可以使用不同数据库或内存存储，但不要改变这些外部行为。若服务端不提供导出功能，应在 `/api/config` 返回 `exports: false`，并确保客户端不会注册导出命令。

## 7. 本地运行和测试

### 7.1 启动当前后端

```powershell
pnpm web:build
$env:PRINTER_USER_PASSWORD = 'local-demo-password'
pnpm server:user -- demo alice
Remove-Item Env:PRINTER_USER_PASSWORD
pnpm server
```

默认地址是 `http://127.0.0.1:5188`。数据库默认位于 `.saas-data/printer.sqlite`。参考后端直接运行 TypeScript，要求 Node.js 24 或更新版本，并需要仓库的构建产物；请在仓库根目录运行上述命令。启用导出时需先执行 `pnpm exec playwright install chromium`，或配置 `PRINTER_CHROMIUM_PATH`。

默认根页面是独立设计器，不会自动接入 SaaS。要验证完整集成，请用 2.1 的示例搭建宿主页面，并让该页面通过同源反向代理转发 `/api` 至参考后端。登录表单向同源 `POST /api/session` 发送 JSON `tenant: demo`、`login: alice` 和创建用户时设置的 `password`；成功后再挂载设计器。也可先在终端验证参考后端：

```powershell
$body = @{ tenant = 'demo'; login = 'alice'; password = 'local-demo-password' }
Invoke-RestMethod http://127.0.0.1:5188/api/session -Method Post `
  -ContentType 'application/json' -Body ($body | ConvertTo-Json) -SessionVariable session
Invoke-RestMethod http://127.0.0.1:5188/api/workspace -WebSession $session
```

新用户预期收到 `workspace: null`。终端会话的 Cookie 不会写入浏览器，宿主页仍需自行登录。

常用环境变量：

| 变量 | 默认值 | 作用 |
| --- | --- | --- |
| `PORT` | `5188` | HTTP 端口 |
| `HOST` | `127.0.0.1` | 监听地址 |
| `PRINTER_DATABASE` | `.saas-data/printer.sqlite` | SQLite 路径 |
| `PRINTER_ORIGIN` | 当前请求 origin | 同源校验的允许 origin |
| `PRINTER_ENABLE_WORKSPACE` | `true` | 工作区开关 |
| `PRINTER_ENABLE_TEMPLATES` | `true` | 模板开关 |
| `PRINTER_ENABLE_EXPORTS` | `true` | 导出开关 |
| `PRINTER_EXPORT_LIFETIME_MS` | `3600000` | 导出任务与文件的有效期（毫秒） |
| `PRINTER_WEB_ROOT` | `dist/web` | 静态前端目录 |
| `PRINTER_CHROMIUM_PATH` | Playwright 默认路径 | 指定 Chromium 可执行文件 |
| `PRINTER_RENDER_ALLOWED_ORIGINS` | 空 | 服务端渲染允许访问的额外 origin，逗号分隔 |

### 7.2 服务端契约测试

```powershell
pnpm server:test
```

该测试使用内存 SQLite 和替身 renderer，不依赖真实浏览器导出，因此适合持续集成。

### 7.3 前端 SaaS 测试

```powershell
pnpm exec vitest run packages/saas/src/__tests__
pnpm typecheck
pnpm web:build
```

前端测试重点覆盖：

- 客户端是否按配置生成正确 URL、请求头和 credentials。
- `401` 是否触发 `onUnauthorized`。
- 插件卸载后是否恢复原命令和模板提供者。
- 远程工作区加载期间的本地编辑是否受到保护。
- 自动保存是否防抖、串行并正确携带 revision。
- 导出取消是否中止轮询并取消服务端任务。
- 偏好设置是否按 key 排队写入。

### 7.4 构建检查

修改 SaaS 前端或渲染链路后至少执行：

```powershell
pnpm typecheck
pnpm web:build
pnpm server:test
```

涉及完整发布构建时执行 `pnpm build`。涉及事件流时，在开发者控制台观察：

```js
window.__designer.events.on('*', console.log)
```

## 8. 常见改动指南

### 新增一个 SaaS API

先改 `types.ts` 的类型和方法，再改 `client.ts` 的默认实现；如果需要设计器行为，再在 `plugin.ts` 注册命令或其他扩展点；最后为 HTTP 实现和插件生命周期分别补测试。

### 更换登录方式

保留 `getSession()`、`logout()` 和 `onUnauthorized` 的语义。可以通过 `headers` 注入 Bearer token，也可以通过 `api` 替换会话方法。认证界面与凭据管理由宿主实现。

### 增加租户级数据

后端存储必须同时记录 `tenantId` 和用户归属，并在每个查询、更新、删除条件中使用当前会话解析出的租户和用户。前端记录不需要重复保存租户信息，租户身份由会话决定。

### 更换导出实现

只要继续实现 `submitExport`、`getExport`、`downloadExport` 和 `cancelExport`，就可以把 Playwright、本地渲染进程、云函数或外部渲染服务替换掉。任务状态和取消语义必须保持一致。

### 关闭某项功能

服务端通过 `/api/config` 返回对应的 `false`，前端 `prepare({ discoverFeatures: true })` 会据此关闭能力。对于固定部署，也可以在 `prepare()` 或 `createPlugin()` 中显式传入 `workspace: false`、`templates: false` 或 `exports: false`。

## 9. 交付检查清单

- [ ] 新 API 已加入 `SaasClient` 和默认 HTTP 实现。
- [ ] 请求和响应遵守现有路径、状态码、版本号和错误语义。
- [ ] 插件能力通过命令、模板库、偏好存储或插件上下文注册。
- [ ] 插件卸载能清理监听器、定时器、命令和未完成任务。
- [ ] 用户和租户隔离有服务端测试。
- [ ] 认证失败、冲突、无效文档和导出失败都进入统一错误出口。
- [ ] `pnpm typecheck`、`pnpm web:build` 和 `pnpm server:test` 通过。
- [ ] 若涉及事件流，已在开发者控制台观察事件结果。
