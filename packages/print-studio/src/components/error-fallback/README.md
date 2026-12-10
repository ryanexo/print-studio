# 通用异常兜底

`core.ts` 定义错误运行时，`browser.ts` 将浏览器异常汇入运行时。两者不依赖 Vue。包主入口提供 `createErrorRuntime()` 和 `installBrowserErrors()`；`ErrorBoundary` 仅供设计器内部使用。

## 默认 SilentException

`SilentException` 继承原生 `Error`，支持可选 `message` 和 `ErrorOptions.cause`；不内置用户文案。使用 ES2022 或提供相应的 Error cause 支持。

`createErrorRuntime()` 自动安装 `silentExceptionRule`：匹配后返回 `{ handled: true, report: false, code: 'silent' }`，不输出控制台，不调用上报器。浏览器适配器对 `SilentException` 同步阻止默认错误报告，因此异步规则执行之前也不会产生默认未处理异常输出。

通过 `Symbol.for` 标识同一个页面内的多份包副本，避免仅依赖 `instanceof` 导致默认规则失效；标识不会穿过 JSON、Worker 或结构化克隆边界，这些情况应在宿主反序列化时重新映射。

宿主提供的 `rules` 优先于默认规则；`defaultRules: false` 关闭内核默认规则，适用于完全替换处理策略。浏览器对 `SilentException` 的默认报告抑制独立于规则配置；自定义处理仍可通过 `report` 输出。其他浏览器监听器不受 `preventDefault` 阻止。

## 增加针对性处理

```ts
import type { ErrorEvent, ErrorRule } from '@printstack/print-studio'
import { createErrorRuntime } from '@printstack/print-studio'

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

## 浏览器监听与设计器错误边界

浏览器适配器默认保留普通错误的默认报告。脚本错误缺少原始异常值时，适配器使用事件消息构造 `Error`。`suppressDefault: true` 对所有捕获错误同步抑制默认报告，仅在宿主已接管日志时启用。`captureResources: true` 捕获资源加载事件。SSR 没有 `window` 时安装返回空卸载函数。一个页面通常只安装一次浏览器监听；组件库应接受宿主运行时，避免自行安装全局监听。

```vue
<error-boundary :runtime="runtime">
  <feature-panel />
  <template #fallback="{ error, reset }">
    <feature-fallback :error="error" :retry="reset" />
  </template>
</error-boundary>
```

设计器内部通过 `ErrorBoundary` 的 fallback 插槽提供界面和已有国际化文案；无插槽时输出空内容。边界捕获后代 Vue 错误并调用运行时，停止向父级传播；`reset` 重新挂载子树。即使异常是 SilentException，边界仍会切换降级界面，静默仅控制上报和全局报告。

边界不捕获自身、fallback、独立 Promise、定时器、路由加载或 SSR 渲染错误。HTTP 错误转换、路由重试、认证恢复需要相应宿主策略。迁移旧项目时替换旧入口，避免两套全局捕获器同时运行。
