# 完整接入流程

本页演示如何从现成的 JSON 模板出发，用 TypeScript 注入业务数据并完成预览、打印和导出。

<WorkflowSteps
  :steps="[
    { title: '1 模板', link: '#第一步-创建实例并加载模板' },
    { title: '2 数据', link: '#第二步-准备业务打印数据' },
    { title: '3 预览', link: '#第三步-模板预览' },
    { title: '4 打印', link: '#第四步-执行打印' },
    { title: '5 导出', link: '#第五步-导出文件与资源释放' },
  ]"
  :current="1"
/>

## 场景目标

以销售订单为例：A4 模板包含订单页眉、跨页明细、末页合计和签字栏。版式只由 `template.json` 控制，每次渲染传入独立的订单及明细数据。

## 第一步：创建实例并加载模板

从[销售订单](/examples/sales-order)示例取出 `template.json`。其 `templates` 定义共享页眉，表格通过 `bindings.rows` 绑定明细，`followBlocks` 定义签字栏的位置。

```ts
import { createDesigner } from '@printstack/print-studio'
import template from './template.json'

const studio = createDesigner({ storage: false })
studio.document.loadJson(JSON.stringify(template))
```

## 第二步：准备业务打印数据

TypeScript 可把业务接口的返回值整理成模板期望的字段。模板不会被改写。

```ts
const input = {
  order: {
    no: 'SO-0261',
    date: '2026-11-25',
    customer: '华东设备服务中心',
    delivery: '仓库自提',
  },
  rows: [{ name: '工业耗材', qty: 2, amount: 25 }],
}
```

## 第三步：模板预览

可选择轻量 iframe 预览或独立完整打印预览（提供页码导航、缩放与打印按钮，无需预先挂载设计器）：

```ts
const previewContainer = document.getElementById('preview-container')

// 方式 A：在指定容器中展示独立完整打印预览
const previewHandle = await studio.preview(input, {
  mode: 'designer',
  container:
    previewContainer instanceof HTMLElement ? previewContainer : undefined,
})

if (previewHandle.warnings.length > 0) {
  console.warn('预览告警：', previewHandle.warnings)
}

// 不再展示时关闭预览
previewHandle.close()
```

## 第四步：执行打印

未安装桌面默认打印目标时，`studio.print()` 会自动生成 `@page` 分页样式并通过隐藏 iframe 调起浏览器打印对话框：

```ts
await studio.print(input, {
  timeoutMs: 30000,
})
```

::: warning 打印结果语义
`studio.print()` resolve 仅表示打印对话框已成功调起（或目标插件已接收任务），**不代表用户确认打印或物理设备已出纸**。如需静默直打并追踪系统打印队列状态，请使用 [桌面打印桥接](/output/desktop-bridge)。
:::

## 第五步：导出文件与资源释放

导出方法只生成结果对象，不自动触发浏览器下载；下载或上传由宿主自行决定。流程结束（包含异常分支）必须在 `finally` 中释放实例：

```ts
function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

try {
  // 1. 导出 PDF Blob
  const { blob, warnings: pdfWarnings } = await studio.toPDF(input)
  if (pdfWarnings.length > 0) {
    console.warn('PDF 告警：', pdfWarnings)
  }
  downloadBlob(blob, 'sales-order.pdf')

  // 2. 导出完整 HTML 字符串
  const { html } = await studio.toHTML(input, { title: '销售订单' })
  console.log('HTML 长度：', html.length)

  // 3. 序列化模板 JSON 供持久化保存
  const templateJson = studio.export.json()
  localStorage.setItem('sales-order-template', templateJson)
} finally {
  studio.dispose()
}
```

## 在线演示

<CodeDemo id="order-full" />

修改 `data.ts` 中的明细数量，对比分页与末页合计，无需改动模板布局。
