# 最佳实践

本页总结在生产业务系统中长期维护 Print Studio 模板、管理实例生命周期、统一捕获异常与扩展能力的推荐工程实践。

## 单位与坐标规范

- 位置、宽高、边距与线宽统一使用 **mm**；字号与字间距使用 **pt**；旋转使用 **度**（绕元素中心顺时针）。
- 页面左上角为原点 `(0, 0)`，Y 轴向下。
- 通过代码拼装坐标时保留最多两位小数，减少浮点误差导致的细微错位。

## 模板与数据流规范

1. **严格分离模板与业务数据**：持久化存储模板 JSON（服务端或自定义存储）；每次渲染时传入业务 `input`，绝不把单次订单数据写回模板。
2. **只读使用快照**：`studio.document.data`、句柄 `data` 与事件负载均只读使用，所有修改走句柄或集合 API。
3. **显式区分空输入与示例数据**：调用 `toHTML({})` 表示空输入，不会自动与示例数据合并；需要按示例数据预览时省略 `input`（`createPrinter()` 下 `input` 始终必填）。
4. **数组属性整体替换**：修改 `columns`、`rows`、`points`、`anchors` 时构造并提交新数组，不要就地 `push` 或修改原数组元素。

## 资源与实例生命周期

- `createDesigner()`、`createPrinter()` 与 `createPrintClient()` 实例使用完毕必须调用 `dispose()`，纯代码流程务必放在 `try / finally` 中。
- `await print()` 返回（浏览器打印对话框已调起）后即可安全 `dispose()`；`preview()` 窗口仍在展示期间不要提前销毁实例，关闭时调用 `previewHandle.close()`。
- `events.on()`、`state.subscribe()`、`errors.addRule()` 与 `client.on()` 均返回解绑函数，应在组件或模块销毁时一并清理。
- Vue 页面内用 `useDesigner()` 创建的实例，通过宿主的 `onScopeDispose(() => studio.dispose())` 清理；跨路由复用的设计器实例在业务模块中用 `createDesigner()` 创建并由模块负责销毁。

## 统一错误处理与告警检查

- **不要忽略 `warnings`**：数据绑定缺失、图片加载超时或格式异常不会中断输出，但全部会写入返回结果的 `warnings` 数组中。
- **按错误码分支**：领域异常类型为 `DesignerException`（`@printstack/print-studio`），Bridge 异常类型为 `PrintClientError`（`@printstack/bridge`），控制流应依据 `error.code` 而非错误文案。
- **接入统一错误运行时**：在 Vue 宿主中可使用 `installVueErrors(app, runtime)` 与 `installBrowserErrors(runtime)` 将未捕获异常汇入同一个 `ErrorRuntime`；外部异步失败可调用 `studio.errors.capture(error, context)` 统一上报。

```ts
import {
  createDesigner,
  createErrorRuntime,
  installBrowserErrors,
} from '@printstack/print-studio'
import { DesignerException } from '@printstack/print-studio'

const errors = createErrorRuntime({
  report(event) {
    console.error('[PrintStudio]', event.context.source, event.error)
  },
})

const uninstallBrowserErrors = installBrowserErrors(errors)
const studio = createDesigner({ storage: false, errors })

try {
  studio.document.loadJson('{"invalid": true}')
} catch (error) {
  if (error instanceof DesignerException) {
    console.warn('领域异常码：', error.code)
  } else {
    studio.errors.capture(error, { source: 'template-loader' })
  }
} finally {
  uninstallBrowserErrors()
  studio.dispose()
}
```

<CodeDemo id="errors" title="统一错误处理与渲染告警演示" :height="520" />

## 事件订阅与状态同步

- 仅需刷新外部工具栏状态（如保存按钮、撤销/重做按钮）时优先使用 `studio.state.subscribe()`，同步且轻量；需要操作 payload 时再订阅 `studio.events.on()`。
- 订阅不会回放当前值，应先读快照再绑定监听。
- 远端自动保存应在业务层对 `document:changed` 做防抖处理；撤销与加载不会重放单条元素事件，同步外部镜像时直接读取 `studio.document.data`。

## 模板 JSON 与扩展维护

- 加载外部或历史 JSON 时始终经过 `studio.document.normalize(raw)` 或 `printer.document.normalize(raw)` 并检查 `skippedTypes`。
- 不要绕过序列化 API 手工拼接或假设内部字段格式；重命名数据源 `key` 后同步更新表达式、表格 `bindings.rows` 与循环 `collection`。
- 新增元素类型一律通过 `defineElement()` 注册（并通过 `resources` 在设计器与打印器间共享），不在业务侧按 `type` 硬编码渲染分支。
- 自定义字体在 `rendering.fonts` 显式声明，确保 `fontFamily` 与 `family` 精确匹配，粗体单独提供对应字重文件。
