# 12. 高级功能与业务集成

## 挂载可视化设计器

工作区与视图分离：`mount` 按需加载设计器（隔离 iframe），纯输出用法不进入设计器加载图。

<PlaygroundEmbed example="mount-designer" title="第 12 课：命令式挂载设计器" :height="720" />

```ts
const studio = createPrintStudio({ storage: false })
await studio.mount({ el: '#designer' }) // resolve 即界面与插件就绪
studio.unmount()  // 只卸视图，文档保留
studio.dispose()  // 销毁工作区
```

Vue 项目改用 `usePrintStudio()` + `<PrintDesigner :studio="studio" />`，见 [Vue 集成](../reference/vue-designer)。

## 事件驱动集成

```ts
// 同步保存按钮状态
const off = studio.events.on('document:changed', () => {
  saveButton.disabled = !studio.document.dirty
})

// 通配诊断（开发环境）
const trace = studio.events.on('*', (type, payload) => console.log(type, payload))

// 清理
off()
trace()
```

完整事件目录与触发时机见 [事件 API](../reference/events)。刷新按钮状态优先 `studio.state.subscribe()`。

## 统一错误处理

```ts
import { createErrorRuntime } from 'print-studio'

const errors = createErrorRuntime({
  report(event) {
    console.error('输出失败', event.context.source, event.error)
    toast.show(event.error.message)
  },
})
const studio = createPrintStudio({ storage: false, errors })

// 外部异步失败也汇入统一处理
try {
  await fetchTemplate()
} catch (error) {
  await studio.errors.capture(error, { source: 'fetch-template' })
}
```

## 插件与自定义元素

```ts
import { definePlugin } from 'print-studio'

const myPlugin = definePlugin({
  name: 'order-tools',
  setup(ctx) {
    ctx.canvas.registerElement(customElementDefinition, { replace: true })
    return { dispose() { /* 清理 */ } }
  },
})
studio.use(myPlugin)
```

扩展点总览见 [插件与扩展](../reference/plugins)。

## SaaS 后端集成

```ts
import { createSaasClient, createSaasPlugin } from 'print-studio/saas'

const client = createSaasClient({ baseUrl: '/api' })
studio.use(createSaasPlugin(client, { templates: { /* 目录 */ } }))
```

提供模板云存储、保存同步等能力；`createSaasTemplateProvider` 供远程模板库。

## Worker 渲染

```ts
const studio = createPrintStudio({
  storage: false,
  rendering: { worker: true, workerTimeoutMs: 60000 },
})
```

HTML 渲染在 Web Worker 执行，主线程不阻塞；部分元素能力（如需要 DOM 的特性）自动回退主线程，`execution.backend` 可诊断。

## 业务集成检查清单

- [ ] 实例在 `finally` 中 `dispose()`
- [ ] 输出 `warnings` 有检查与上报
- [ ] 事件订阅有解绑
- [ ] 模板 JSON 版本兼容策略（`skippedTypes` 提示）
- [ ] 自定义字体 CORS 配置
- [ ] 打印场景引导用户勾选「背景图形」

教程完结。回顾全程：[完整打印工作流](../workflow/)。
