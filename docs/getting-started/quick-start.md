# 快速开始

[在首页直接体验设计器](/#online-demo)不需要安装任何依赖。要接入自己的页面，从下面的订单样张开始：模板可以编辑和保存，预览和打印使用本次传入的订单数据。

## 最小接入 {#minimal-integration}

<!--@include: ./minimal-include.md-->

## 用业务数据预览、打印、导出

最小接入中的 `preview` / `print` 按钮共用一份 `input`。业务里可以随时换数据、换输出方式，模板不会改变：

```ts
// input 的顶层键与模板数据源 key 对应
const input = {
  order: { number: 'SO-2026-001', customer: '华东设备服务中心' },
  rows: [
    { name: '工业耗材', qty: 2, amount: 25 },
    { name: '检修服务', qty: 1, amount: 480 },
  ],
}

// 独立完整打印预览：分页导航、缩放与「打印数据」编辑
await studio.preview(input, { mode: 'designer' })

// 调起浏览器打印对话框；resolve 仅表示对话框已调起，不代表已出纸
await studio.print(input)

// 导出结果对象，下载或上传由业务决定
const { blob, warnings } = await studio.toPDF(input)
if (warnings.length > 0) console.warn('渲染告警：', warnings)
const { html } = await studio.toHTML(input, { title: '销售订单' })
```

- 数据字段与模板对不上时不会中断输出，原因会记录在 `warnings` 中——始终检查它。
- 数据源声明与绑定表达式的写法见[数据源](/features/data-source)；表格、循环等动态排布见[核心特色功能](/features/)。

## 接到业务系统

示例用 `localStorage` 保存版式。接入业务时，把 `onSave` 换成写回模板的请求，把 `saved` 换成读取到的模板 JSON，把 `input` 换成当次的完整订单。单页应用应在组件卸载时调用 `studio.dispose()`，不要仅依赖示例中的 `pagehide`。

- [嵌入设计器并保存业务模板](/integration/print-studio)，或跟做 [Vue 3、React、Angular 框架示例](/integration/frameworks)。
- 只输出、不编辑模板时，使用[纯输出运行时](/output/headless-printer)；需要静默打印时，阅读 [Bridge 接入](/integration/bridge)和 [Desktop 配置](/integration/desktop)。
- 不写代码也能学习模板制作：[设计器使用手册](/designer-guide/)。
