# @printstack/saas

Print Studio 的可选 SaaS 插件。安装此包和兼容版本的 `@printstack/print-studio`：

```sh
pnpm add @printstack/print-studio @printstack/saas
```

```ts
import { createDesigner } from '@printstack/print-studio'
import { createSaasClient } from '@printstack/saas'

const client = createSaasClient({
  baseUrl: '/api-service',
  headers: () => ({ Authorization: `Bearer ${getAccessToken()}` }),
  hooks: { onUnauthorized: handleUnauthorized },
})
const studio = createDesigner({ storage: false, persistPreferences: false })
await studio.use(client, {
  workspace: true,
  templates: true,
  preferences: true,
})
```

宿主负责登录及凭据管理。`headers`、`credentials`、`fetcher` 和 `api` 可自定义认证与传输；`hooks.onUnauthorized` 处理 401。`prepare()` 默认不检查会话，设置 `authenticate: true` 可显式调用 `getSession()`；退出命令默认关闭，设置 `logout: true` 可启用。可用 `api.logout` 和 `hooks.onLogout` 自定义退出行为。插件不提供登录页面。

工作区、模板和导出默认开启；偏好设置默认跟随工作区。传入部分选项不会关闭其余默认功能，启用 `discoverFeatures` 时未显式指定的功能由服务端配置决定。

更多集成选项及参考服务端接口见仓库中的 `src/DEVELOPMENT.md`。
