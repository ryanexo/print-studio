# 通用异常兜底

此目录为可单独迁移的 TypeScript 源码包，无项目别名、路由、状态管理、HTTP 协议、UI 库或国际化依赖。`core`、`browser`、`exceptions` 和 `rules` 入口不依赖 Vue；`vue`、`boundary` 和根入口需要 Vue 3.3+。没有导入即安装的副作用。

## 迁移与使用

将整个 `packages/error-handling` 复制到其他项目即可。可在目标工作区中声明 `"@internal/error-handling": "workspace:*"` 后安装依赖，也可将 `src` 复制到目标源码目录并使用相对路径导入。使用源码包的构建工具需要支持 TypeScript（例如 Vite）；当前没有提供供纯 JavaScript/Node 直接执行的构建产物。组件库打包时应将 Vue 保留为外部依赖。

```ts
import { createErrorRuntime } from '@internal/error-handling/core'
import { installBrowserErrors } from '@internal/error-handling/browser'
import { SilentException } from '@internal/error-handling/exceptions'
import { installVueErrors } from '@internal/error-handling/vue'

const runtime = createErrorRuntime()
const disposeVue = installVueErrors(app, runtime)
const disposeBrowser = installBrowserErrors(runtime)

function disposeErrorHandling() {
  disposeBrowser()
  disposeVue()
}

app.onUnmount(disposeErrorHandling)

if (import.meta.hot) {
  import.meta.hot.dispose(disposeErrorHandling)
}

async function onSubmit() {
  if (operationWasHandledLocally()) {
    throw new SilentException()
  }

  await submit()
}
```

`app`、`operationWasHandledLocally` 和 `submit` 由宿主提供；Vue 事件中可正常使用 `onSubmit`。Vue 3.3/3.4 没有 `app.onUnmount`，需在宿主销毁应用时调用卸载函数。普通组件生命周期、`throw`、`await` 不需要改写。被业务 `catch` 消化的异常不会到达全局；独立任务可显式调用 `await runtime.capture(error)`。

## 默认 SilentException

`SilentException` 继承原生 `Error`，支持可选 `message` 和 `ErrorOptions.cause`；不内置用户文案。使用 ES2022 或提供相应的 Error cause 支持。

`createErrorRuntime()` 自动安装 `silentExceptionRule`：匹配后返回 `{ handled: true, report: false, code: 'silent' }`，不输出控制台，不调用上报器。Vue 适配器不再传递已处理异常给宿主旧处理器。浏览器适配器对 `SilentException` 同步阻止默认错误报告，因此异步规则执行之前也不会产生默认未处理异常输出。

通过 `Symbol.for` 标识同一个页面内的多份包副本，避免仅依赖 `instanceof` 导致默认规则失效；标识不会穿过 JSON、Worker 或结构化克隆边界，这些情况应在宿主反序列化时重新映射。

宿主提供的 `rules` 优先于默认规则；`defaultRules: false` 关闭内核默认规则，适用于完全替换处理策略。浏览器对 `SilentException` 的默认报告抑制独立于规则配置；自定义处理仍可通过 `report` 输出。其他浏览器监听器不受 `preventDefault` 阻止。

## 增加针对性处理

```ts
import type { ErrorEvent, ErrorRule } from '@internal/error-handling/core'
import { createErrorRuntime } from '@internal/error-handling/core'

class RetryableException extends Error {}

const retryableRule: ErrorRule = {
  match: function match(event: ErrorEvent) {
    return event.error instanceof RetryableException
  },
  handle: async function handle(event: ErrorEvent) {
    await recoverOperation(event.error)
    return { handled: true, code: 'recovered' }
  },
}

const runtime = createErrorRuntime({
  rules: [retryableRule],
  report: reportError,
  onFailure: reportHandlingFailure,
})
```

`recoverOperation`、`reportError` 和 `reportHandlingFailure` 由宿主实现。新增异常只需定义 Error 子类和规则，不需要修改内核或适配器。也可采用错误码、结构校验等识别方式，无需继承专用基类。

- 按顺序选择第一个匹配且成功处理的规则，返回值终止匹配；`handled: false` 也不会继续匹配。规则抛错时记录处理失败并尝试后续规则。
- `runtime.addRule(rule, { prepend: true })` 可前置规则，返回函数移除本次注册；每次处理使用规则快照。
- `report(event, decision)` 默认接收全部结果；`decision.report === false` 跳过上报。宿主负责过滤、脱敏、采样和告警。原始错误可能含请求或凭证，不应直接上传。
- 无上报器时，未处理错误输出控制台。规则、上报器失败交给 `onFailure`；它再次失败时输出控制台，避免重新抛入全局监听。
- `capture` 保留原始 `unknown`，每个运行时独立，仅合并同一对象的并发处理，完成后允许再次处理。原始值不去重。
- 规则和上报器不得等待本运行时对同一错误的再次 `capture`，否则会等待自身。会话失效等跨对象并发控制由宿主规则实现。

## 适配器与组件边界

Vue 适配器将未知错误交给已有 `errorHandler`；处理器自身同步或异步失败由运行时捕获。卸载时仅在当前处理器属于本适配器时恢复原值。每个应用安装一次；叠加安装需逆序卸载。组件实例不进入默认上报数据，阶段信息保留在 `context.info`。

浏览器适配器默认保留普通错误的默认报告。脚本错误缺少原始异常值时，适配器使用事件消息构造 `Error`。`suppressDefault: true` 对所有捕获错误同步抑制默认报告，仅在宿主已接管日志时启用。`captureResources: true` 捕获资源加载事件。SSR 没有 `window` 时安装返回空卸载函数。一个页面通常只安装一次浏览器监听；组件库应接受宿主运行时，避免自行安装全局监听。

```vue
<error-boundary :runtime="runtime">
  <feature-panel />
  <template #fallback="{ error, reset }">
    <feature-fallback :error="error" :retry="reset" />
  </template>
</error-boundary>
```

从 `@internal/error-handling/boundary` 导入 `ErrorBoundary`。宿主通过 fallback 插槽提供界面和已有国际化文案；无插槽时输出空内容。边界捕获后代 Vue 错误并调用运行时，停止向父级传播；`reset` 重新挂载子树。即使异常是 SilentException，边界仍会切换降级界面，静默仅控制上报和全局报告。

边界不捕获自身、fallback、独立 Promise、定时器、路由加载或 SSR 渲染错误。HTTP 错误转换、路由重试、认证恢复需要相应宿主策略。迁移旧项目时替换旧入口，避免两套全局捕获器同时运行。
