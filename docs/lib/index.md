---
layout: home

hero:
  name: Print Studio
  text: Web 打印，从此简单
  tagline: 轻量级 Web 打印解决方案：可视化设计模板、绑定业务数据，即可预览、打印并导出 HTML / PDF。
  actions:
    - theme: brand
      text: 快速开始
      link: ./guide/getting-started
    - theme: alt
      text: 为什么选择 Print Studio
      link: ./guide/capabilities
    - theme: alt
      text: 在线 Playground
      link: ./playground/index.html
      target: _blank
      rel: 'noopener'

features:
  - icon: 🎨
    title: 可视化设计器
    details: 宿主页面零样式接入；多页管理、标尺参考线、撤销重做开箱即用，任何前端框架均可集成。
    link: ./guide/getting-started
    linkText: 接入指南
  - icon: 📦
    title: 八种内置打印元素
    details: 文本、矩形、圆形、线条、图片、条形码、二维码、表格开箱即用；全部经注册表驱动，可用同一契约注册自定义元素。
    link: ./reference/element
    linkText: 元素 API
  - icon: 🔗
    title: 数据绑定与循环
    details: 字符串表达式与结构化绑定把元素属性连到业务数据；循环区块平铺标签，表格跨页续排、补空行与每页合计。
    link: ./reference/data-binding
    linkText: 数据绑定参考
  - icon: 🖨️
    title: 完整输出链路
    details: 预览、浏览器打印、独立 HTML 与 PDF Blob 走同一条渲染管线；字体自动收集、旋转元素光栅化，全程在浏览器内完成。
    link: ./reference/output
    linkText: 输出 API
  - icon: ⚡
    title: 纯输出运行时
    details: 模板定稿后用 createPrintRenderer() 接收模板 JSON 与业务数据直接输出，不加载任何编辑 UI，适合业务系统集成。
    link: ./reference/renderer
    linkText: createPrintRenderer()
  - icon: 🧩
    title: 注册表式扩展
    details: defineElement()、definePlugin() 注册自定义元素、解析器、命令与面板，不改内核代码，遵循开闭原则。
    link: ./reference/plugins
    linkText: 插件与扩展
---

## 30 秒接入

::: code-group

```bash [npm]
npm install @printstack/print-studio
```

```bash [pnpm]
pnpm add @printstack/print-studio
```

```bash [yarn]
yarn add @printstack/print-studio
```

```bash [bun]
bun add @printstack/print-studio
```

:::

```ts
import { createPrintStudio } from '@printstack/print-studio'

// 1. 创建工作区，挂载可视化设计器（容器需有明确高度）
const studio = createPrintStudio()
await studio.mount({ el: '#designer' })

// 2. 注入业务数据，选择输出动作
const input = { order: { number: 'SO-20261115-001' } }
await studio.preview(input) // 全屏预览层
await studio.print(input) // 调起浏览器打印对话框
const { blob } = await studio.toPDF(input) // PDF Blob，交给宿主下载或上传
```

## 下一步

- 接入业务系统的全套流程（安装 → 嵌入 → 保存加载 → 预览打印）：[快速开始](./guide/getting-started)
- 只用代码完成「建模板 → 绑定数据 → 打印 → 导出」全流程：[完整接入流程](./guide/workflow)
- 系统学习库集成的 12 个环节：[循序渐进教程](./tutorial/)
- 查询实例方法、参数与返回值：[API 参考](./reference/studio)
