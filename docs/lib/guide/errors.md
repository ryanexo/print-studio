# 异常处理与输出边界

## 统一异常处理

`createPrintStudio` 的输出方法捕获运行失败后先调用 `studio.errors.capture(error, { source })`，再重新抛出原异常，调用方可以在业务边界处理失败。`source` 分别为 `runtime.html`、`runtime.pdf`、`runtime.preview`、`runtime.print`。

```ts
import { createErrorRuntime, createPrintStudio } from 'print-studio'

const errors = createErrorRuntime({
  report(event, decision) {
    console.error(event.context.source, event.error, decision)
  },
})

const studio = createPrintStudio({ errors })
```

`report` 用于接入宿主日志系统。`createErrorRuntime` 默认包含静默异常规则；没有匹配规则也没有自定义 `report` 时使用控制台记录。独立打印运行时不自动提供设计器的弹窗或 toast 展示。

| API | 含义 |
| --- | --- |
| `errors.capture(error, context?)` | 返回 `Promise<ErrorResult>`，`context` 未传时来源为 `manual` |
| `errors.addRule(rule, { prepend? }?)` | 添加策略，返回移除函数；`prepend` 可提高优先级 |
| `ErrorRule.match(event)` | 是否匹配该错误 |
| `ErrorRule.handle(event)` | 返回 `{ handled, report?, code?, data? }`，支持 Promise |

按规则顺序采用第一个匹配的处理结果。`report: false` 关闭该结果上报；`handled` 表示已处理。结果含 `duplicate`，同一错误对象在处理中的重复捕获会复用任务，该机制不是永久去重。

`ErrorEvent`、`ErrorRule`、`ErrorRuntime` 可从主入口导入。其他关联类型可从函数签名推导，未从入口按名称导出的类型不可通过内部路径导入。

## 设计器错误

设计器插件内将独立异步任务的失败汇入上下文：

```ts
await ctx.errors.capture(error, { source: 'business.load-template' })
```

契约违反抛出 `Error`；需要用户知道的领域失败使用 `DesignerException`（从 `print-studio/core` 导入）。未选中、用户取消等预期分支使用守卫或就地提示。

命令异常经 `command:error` 自动汇入，`commands.execute()` 返回 `false`；组件暴露的 `save()` 捕获展示后仍会拒绝。不要假设所有公开方法具有相同的错误返回方式。

## 输出告警与限制

| 场景 | 实际边界 |
| --- | --- |
| 绑定数据缺失 | 检查顶层键、数组路径与返回的 `warnings` |
| 元素缺失或输出降级 | 隐藏或未知类型可能跳过，单元素失败可局部降级；也要检查控制台 |
| 混合纸张尺寸 | PDF 为各页设置尺寸；HTML 的全局 `@page size` 使用第一页尺寸 |
| 中文 PDF | 部分文字经 Canvas 光栅化，不保证所有文字可选择 |
| 旋转 PDF | 使用 XHTML / SVG foreignObject / Canvas 路径，跨域资源或解码失败可能降级 |
| `rasterPxPerMm` | 影响旋转元素路径，不统一控制所有文本的光栅密度 |
| 图片与字体 | 必须允许浏览器访问资源；预览等待解码及字体就绪，资源超时会失败 |
| 服务端调用 | 不能把整个运行时视为无 DOM 的 SSR / Node 打印引擎 |
| 浏览器打印 | 需要用户与系统打印对话框交互，不提供静默打印或打印机完成状态 |
| Worker | 开启配置后仍可能因自定义解析器、元素能力或环境限制回退 |

关闭预览时使用 `handle.close()`，宿主页面或业务模块销毁时调用 `studio.dispose()`。组件挂载的设计器由组件自动销毁；自行创建的编辑器上下文需要调用 `ctx.dispose?.()`。
