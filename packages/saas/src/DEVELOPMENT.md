# SaaS 功能开发文档

本文档说明当前 SaaS 插件的前端集成方式、可扩展边界、后端 HTTP 契约，以及如何替换或重新实现现有测试后端。

文档对应的代码目录是 `packages/saas/src`。当前参考后端位于 `apps/saas-server/`，服务端集成测试位于 `tests/saas.server.check.mjs`。

## 1. 功能分层

SaaS 功能分为三层：

| 层 | 代码 | 职责 |
| --- | --- | --- |
| HTTP 客户端 | `client.ts` | 将 REST 接口转换为 `SaasClient` 方法，处理认证凭据、请求头、错误和路径配置 |
| 集成入口 | `integration.ts` | 创建客户端、发现服务能力、认证、预加载工作区和偏好设置 |
| 设计器插件 | `plugin.ts` | 将工作区持久化、模板库、导出命令、退出命令接入设计器插件系统 |

`types.ts` 是前后端共享的前端契约入口。新增能力时，先判断它属于 HTTP 客户端方法、插件能力还是应用启动逻辑，再在对应层扩展。

核心约束：

- 通过 `PluginDefinition`、命令、模板库和事件机制接入设计器，不在组件中直接修改 store。
- 工作区数据的唯一来源仍然是设计器文档 store；SaaS 插件只负责加载、保存和冲突处理。
- 异常交给 `ctx.errors.capture(...)` 统一处理。不要在服务层捕获后静默吞掉错误。
- 插件卸载必须撤销命令、模板提供者、监听器、定时器和未完成的导出任务。

## 2. 最小接入方式

### 2.1 使用默认 HTTP 客户端

```ts
import { createDesigner } from '@printstack/print-studio'
import { createSaasClient } from '@printstack/saas'

const saas = createSaasClient()
const prepared = await saas.prepare({
  discoverFeatures: true,
  authenticate: true,
})

const studio = createDesigner(prepared.designerOptions)
await studio.mount({ el: '#designer', plugins: [prepared.plugin] })

// 不再需要时，先卸载视图及其插件，再释放准备对象。
studio.unmount()
prepared.dispose()
studio.dispose()
```

`prepare()` 会按配置执行以下流程：

1. 可选调用 `GET /api/config`，读取服务端功能开关。
2. 显式设置 `authenticate: true` 时调用 `GET /api/session`。
3. 工作区启用时调用 `GET /api/workspace`。
4. 偏好设置启用时调用 `GET /api/preferences`。
5. 返回设计器选项和一个待安装的 SaaS 插件。

宿主负责认证、凭据管理和未授权处理；独立设计器不会自动接入 SaaS。可以在挂载时安装插件：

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
      discoverFeatures: true,
      awaitWorkspace: true,
    })
  },
})
```

### 2.2 直接安装插件

当宿主已经完成认证和工作区加载时，可以跳过 `prepare()`，直接安装：

```ts
const client = createSaasClient()
context.plugins.use(
  client.createPlugin({
    exports: true,
    logout: true,
    preferences: true,
    templates: true,
    workspace: true,
  }),
)
```

这种方式适合已有应用启动流程的场景。若没有传入 `initialRevision` 或 `initialSnapshot`，启用 `workspace` 后插件安装时会读取远程工作区。

## 3. 功能开关与生命周期

`SaasPluginOptions` 支持以下选项：

| 选项 | 默认行为 | 作用 |
| --- | --- | --- |
| `workspace` | 由 `prepare()` 的服务端能力决定，否则默认开启 | 加载和保存远程工作区；关闭后不替换本地持久化策略 |
| `templates` | 由服务端能力决定，否则默认开启 | 注册 SaaS 模板库来源 `saas` |
| `exports` | 由服务端能力决定，否则默认开启 | 接管 `export.html` 和 `export.pdf` 命令，提交服务端导出任务 |
| `preferences` | 工作区开启时默认开启 | 将偏好设置读写映射到服务端 |
| `logout` | 默认关闭 | 注册 `saas.logout` 命令 |
| `saveDelayMs` | 800 ms | 文档变更后的自动保存延迟 |
| `initialRevision` | 0 | 已知工作区版本，适合宿主提前加载数据 |
| `initialSnapshot` | 无 | 已知的初始文档快照，防止准备期间覆盖本地编辑 |

准备对象和插件都有销毁要求：

```ts
const prepared = await client.prepare()
const context = createEditorContext(prepared.designerOptions)
context.plugins.use(prepared.plugin)

// 先移除插件，再销毁准备对象和设计器上下文。
context.plugins.dispose('saas:services')
prepared.dispose()
context.dispose?.()
```

如果插件仍处于安装状态，调用 `prepared.dispose()` 会抛错，这是为了避免留下活动的保存任务或偏好设置队列。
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

替换方法必须遵守 `types.ts` 中的输入输出类型。这样可以在不修改 `plugin.ts` 的情况下接入 GraphQL、RPC、桌面端桥接层或内存测试替身。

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
5. 在 `app/index.ts` 中只处理应用启动和未授权跳转，不把业务逻辑放进登录页。
6. 在 `__tests__` 中增加客户端替身和插件生命周期测试。

不要在 Vue 组件中直接调用 `fetch`、直接访问 SaaS 数据库或直接修改编辑器 store。组件应调用已经注册的命令或通过编辑器上下文使用公开能力。

### 4.4 工作区保存模型

工作区采用乐观并发版本号：

- 首次保存使用 `revision: 0`。
- 成功后服务端返回递增后的 `revision`。
- 后续保存必须携带最近一次成功返回的版本号。
- 版本不匹配时服务端返回 `409`，插件将其标记为冲突并停止继续自动保存。

插件会合并连续文档变更，在 `saveDelayMs` 到期后保存；保存期间的并发保存会串行等待。用户执行 `file.save` 或 `document.save` 时会立即保存并显示成功提示。

如果远程加载期间本地文档已经发生变化，插件不会覆盖本地编辑，而是上报 `saas.conflict`。

### 4.5 服务端导出模型

导出命令执行以下流程：

1. 调用 `submitExport()` 创建任务。
2. 每 500 ms 轮询 `getExport()`。
3. 任务完成后调用 `downloadExport()` 下载文件。
4. 将文件交给 `ctx.output.download()`。
5. 用户取消或插件卸载时通过 `cancelExport()` 取消任务。

导出任务状态是 `queued`、`running`、`completed`、`failed` 或 `cancelled`。失败时使用服务端返回的 `error` 生成 `saas.export-failed` 异常。

## 5. 当前后端 HTTP 契约

默认路径可以通过 `SaasPaths` 覆盖。除 `GET` 外的请求必须同源；默认服务端使用 HttpOnly、SameSite Strict 的 `printer_session` Cookie。

### 5.1 配置和会话

| 方法 | 路径 | 请求 | 响应 |
| --- | --- | --- | --- |
| `GET` | `/api/config` | 无 | `{ mode: 'saas', features: { workspace, templates, exports } }` |
| `POST` | `/api/session` | `{ tenant, login, password }` | `{ user }`，并设置 `printer_session` Cookie |
| `GET` | `/api/session` | Cookie | `{ user }` |
| `DELETE` | `/api/session` | Cookie | `{ ok: true }`，清除 Cookie |

登录失败返回 `401`；同一来源在短时间内连续失败会返回 `429`。未认证访问受保护资源返回 `401`。

### 5.2 工作区

| 方法 | 路径 | 请求 | 响应 |
| --- | --- | --- | --- |
| `GET` | `/api/workspace` | 无 | `{ workspace: null \| { document, revision, updatedAt } }` |
| `PUT` | `/api/workspace` | `{ revision, document }` | `{ revision, updatedAt }` |

`document` 必须是有效打印文档，且 `parserVersion` 必须为当前版本 `1.0.0`（未传时服务端会补齐）。版本冲突返回 `409`，文档无效返回 `400`。

### 5.3 偏好设置

| 方法 | 路径 | 请求 | 响应 |
| --- | --- | --- | --- |
| `GET` | `/api/preferences` | 无 | `{ preferences: Record<string, string> }` |
| `PUT` | `/api/preferences/:key` | `{ value: string }` | `{ ok: true }` |

前端的 `createSaasPreferenceStorage()` 会按 key 串行写入，并在写入失败时通过错误出口上报。

### 5.4 模板

| 方法 | 路径 | 请求 | 响应 |
| --- | --- | --- | --- |
| `GET` | `/api/templates` | 无 | `{ templates: SaasTemplateRecord[] }` |
| `POST` | `/api/templates` | `{ document }` | `201 { template }` |
| `GET` | `/api/templates/:id` | 无 | `{ template }` |
| `PUT` | `/api/templates/:id` | `{ revision, document }` | `{ template }` |
| `DELETE` | `/api/templates/:id` | `{ revision }` | `{ template }` |

列表接口可以只返回元数据；模板正文在用户打开模板时通过单项 `GET` 惰性加载。更新和删除都必须校验版本号。

### 5.5 导出任务

| 方法 | 路径 | 请求 | 响应 |
| --- | --- | --- | --- |
| `POST` | `/api/exports` | `{ format: 'html' \| 'pdf', document, input? }` | `202 { job }` |
| `GET` | `/api/exports/:id` | 无 | `{ job }` |
| `GET` | `/api/exports/:id/file` | 无 | HTML 或 PDF 文件流 |
| `DELETE` | `/api/exports/:id` | 无 | `{ job }` |

任务和文件必须按租户及用户隔离。文件未准备好时返回 `409`；任务不存在或不属于当前用户时返回 `404`。

## 6. 如何替换当前测试后端

有三种推荐方式，按开发目标选择。

### 6.1 只替换前端请求层：内存 API

适合组件测试、插件测试和快速开发。实现完整或部分 `SaasClient`：

```ts
import type { SaasClient } from '@printstack/saas'

export function createMemorySaasApi(): Partial<SaasClient> {
  let revision = 0
  let document = null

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
      return document ? { document, revision, updatedAt: Date.now() } : null
    },
    async saveWorkspace(nextRevision, nextDocument) {
      if (nextRevision !== revision) {
        throw { status: 409 }
      }
      document = nextDocument
      revision += 1
      return { revision, updatedAt: Date.now() }
    },
  }
}
```

注意：示例只展示契约形状；正式测试替身应为 `revision`、用户隔离和错误分支增加断言，不要用 `as any` 绕过类型。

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

- `apps/saas-server/index.mjs`：读取环境变量、打开数据库、创建渲染器和 HTTP 服务。
- `apps/saas-server/database.mjs`：SQLite 表结构、认证、租户隔离、版本控制和任务存储。
- `apps/saas-server/http.mjs`：静态资源和 `/api/*` 路由。
- `apps/saas-server/jobs.mjs`：导出任务队列、取消和恢复。
- `apps/saas-server/renderer.mjs`：使用 Playwright 加载 `dist/server-render` 并调用浏览器渲染。
- `apps/saas-server/user.mjs`：创建测试用户。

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
pnpm build:web
$env:PRINTER_USER_PASSWORD = 'correct-horse-battery'
pnpm server:user -- demo alice
pnpm server
```

默认地址是 `http://127.0.0.1:5188`。数据库默认位于 `.saas-data/printer.sqlite`。独立设计器不自动连接此服务；使用 SaaS 时需由宿主接入插件并处理认证。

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
| `PRINTER_WEB_ROOT` | `dist/web` | 静态前端目录 |
| `PRINTER_CHROMIUM_PATH` | Playwright 默认路径 | 指定 Chromium 可执行文件 |
| `PRINTER_RENDER_ALLOWED_ORIGINS` | 空 | 服务端渲染允许访问的额外 origin，逗号分隔 |

### 7.2 服务端契约测试

```powershell
pnpm test:server
```

该测试使用内存 SQLite 和替身 renderer，不依赖真实浏览器导出，因此适合持续集成。

### 7.3 前端 SaaS 测试

```powershell
pnpm exec vitest run packages/saas/src/__tests__
pnpm typecheck
pnpm build:web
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
pnpm build:web
pnpm test:server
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
- [ ] `pnpm typecheck`、`pnpm build:web` 和 `pnpm test:server` 通过。
- [ ] 若涉及事件流，已在开发者控制台观察事件结果。
