# 浏览器预览与打印

本页说明如何在浏览器内展示注入业务数据后的成品预览（支持轻量 iframe 模式与独立完整打印预览模式），以及如何调起浏览器系统打印对话框。预览、打印与 HTML / PDF 导出共用同一条渲染管线，切换输出方式不需要改模板；选型对比见[指南总览](/getting-started/#选择接入路径)。

## 输出形态辨析

| 动作 | 入口 | 用途 |
| --- | --- | --- |
| 轻量成品预览 | `studio.preview(input)` | 在全屏遮罩或指定容器的 sandbox iframe 中展示渲染结果 |
| 独立完整打印预览 | `studio.preview(input, { mode: 'designer' })` | 无需挂载设计器，直接展示带分页导航、缩放和打印按钮的完整预览窗口 |
| 预览已排版的 HTML | `attachPrintPreview(...)` | 将业务侧已有完整 HTML 挂载到只读打印预览窗口 |
| 浏览器打印 | `studio.print(input)`（未配置默认插件目标） | 创建隔离隐藏 iframe 并调起浏览器系统打印对话框 |

## 预览模板成品

### 轻量 iframe 预览与独立完整预览

```ts
import { createDesigner } from '@printstack/print-studio'

const studio = createDesigner({ storage: false })

async function openPreview(): Promise<void> {
  const input = { order: { number: 'SO-2026-001' } }

  // 1. 轻量 iframe 全屏预览
  const iframeHandle = await studio.preview(input, { timeoutMs: 30000 })
  if (iframeHandle.warnings.length > 0) {
    console.warn('预览告警：', iframeHandle.warnings)
  }
  iframeHandle.close()

  // 2. 独立完整打印预览（无需先 studio.mount()，可嵌入指定容器）
  const container = document.getElementById('preview-host')
  const designerPreview = await studio.preview(input, {
    mode: 'designer',
    container: container instanceof HTMLElement ? container : undefined,
    designer: {
      themeMode: 'light',
      showPrintData: false,
    },
  })

  // 不再展示时主动释放预览会话
  designerPreview.close()
}
```

- `mode: 'designer'` 支持通过 `designer.showPrintData: true` 开启「打印数据」编辑入口，通过 `designer.dialog` 配置弹窗宽高、拖动及 Esc/遮罩关闭行为。
- 预览界面样式由独立 iframe 隔离，主题跟随宿主 `theme-mode` 或显式 `designer.themeMode`，不会改变纸张和打印内容颜色。
- 预览先显示可关闭的加载界面；使用内置 HTML 解析器预览长文档时，正文和缩略图只挂载可见区域附近的页面，跳页时再生成对应内容。`preview()` 在首屏就绪后返回句柄；不要通过预览 iframe 打印整份文档，请使用预览中的「打印」或 `print()`。
- 关闭窗口、调用 `handle.close()` 或 `studio.dispose()` 会自动释放预览会话与资源；预览打开期间不要提前销毁 `studio`。

<CodeDemo id="preview" title="容器内打印预览" :height="540" />

## 执行浏览器打印

当未通过插件设置默认打印目标（如桌面打印）时，调用 `studio.print()` 会自动生成 `@page` 尺寸与分页样式，并在隔离的隐藏 iframe 中调起浏览器打印对话框。示例文件可取自[快递面单](/examples/shipping-label)：

```ts
import { createDesigner } from '@printstack/print-studio'

import { input } from './data'
import template from './template.json'

const studio = createDesigner({ storage: false })

try {
  studio.document.loadJson(JSON.stringify(template))
  await studio.print(input, { timeoutMs: 30000 })
} finally {
  // print() resolve 表示打印对话框已调起，此时可以安全释放实例
  studio.dispose()
}
```

<CodeDemo id="print" title="浏览器打印" :height="520" />

## 限制与注意事项

- **返回成功不等于物理出纸**：浏览器不向网页暴露用户点击「打印」还是「取消」，也不回传打印机状态；请勿仅凭 `print()` resolve 将业务单据标记为「已出纸」。需要静默直打和任务回执时请使用 [桌面打印桥接](./desktop-bridge)。
- **资源清理**：隐藏 iframe 在触发 `afterprint` 后自动清理，并以 60 秒作为兜底超时。
- **并发行为**：每次 `print()` 都会创建独立隐藏 iframe，不做自动排队或合并，业务按钮在打印调起期间应做好防重复点击。
- 完整选项与 `attachPrintPreview()` 签名见 [输出与渲染 API](/api/output)。
