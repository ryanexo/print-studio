---
layout: home

hero:
  name: Print Studio
  text: 库集成开发文档
  tagline: 浏览器端打印模板库——可视化设计器与纯代码 API 双路径，创建模板、绑定数据、预览、打印、导出 HTML / PDF
  actions:
    - theme: brand
      text: 快速开始
      link: ./guide/getting-started
    - theme: alt
      text: 循序渐进教程
      link: ./tutorial/
    - theme: alt
      text: 在线 Playground
      link: ./playground/index.html
      target: _blank
      rel: 'noopener'

features:
  - icon: 🧭
    title: 渐进式教程
    details: 从创建实例到批量导出，12 课循序渐进，关键课程配有可在线修改运行的示例。
    link: ./tutorial/
    linkText: 开始学习
  - icon: 🖨️
    title: 完整打印工作流
    details: 创建实例 → 模板 → 元素 → 绑定 → 预览 → 打印 → 导出，一条主线覆盖预览、打印、导出全部输出动作。
    link: ./workflow/
    linkText: 完整工作流
  - icon: 📚
    title: 结构化 API 参考
    details: DesignStudio 全部成员、八种内置元素 props、输出选项与事件目录，参数表 + TypeScript 定义。
    link: ./reference/studio
    linkText: 查询 API
  - icon: ⚡
    title: 可交互 Playground
    details: 在线修改并运行示例，实时查看输出效果，与项目集成后的行为一致。
    link: ./playground/index.html?mode=editor
    linkText: 打开编辑器
    target: _blank
  - icon: 🔗
    title: 数据绑定与批量
    details: 表达式与结构化绑定注入业务数据，循环区块平铺标签，表格跨页与补空行。
    link: ./reference/data-binding
    linkText: 数据绑定
  - icon: 🧩
    title: 业务案例库
    details: 商品标签、快递面单、销售订单、出入库单、多页报表等 8 个完整案例，附完整代码与示例数据。
    link: ./examples/product-label
    linkText: 浏览案例
---

# 按任务导航

| 任务 | 推荐入口 |
| --- | --- |
| 安装并运行第一个模板 | [快速开始](./guide/getting-started) |
| 从零系统学习库集成 | [循序渐进教程](./tutorial/) |
| 仅用代码完成「建模板 → 打印 → 导出」全流程 | [完整打印工作流](./workflow/) |
| 查询实例的方法、参数和返回值 | [API 参考](./reference/studio) |
| 查询元素的属性（文本 / 表格 / 条形码等） | [内置元素](./reference/element-text) |
| 注入业务数据、格式化、循环明细 | [数据绑定](./reference/data-binding) |
| 预览窗口、打印行为与导出选项 | [预览 / 打印 / 导出](./reference/output) |
| 已有模板 JSON 直接输出，不加载编辑界面 | [createPrintRenderer](./reference/renderer) |
| 商品标签、快递面单等案例 | [业务案例](./examples/product-label) |
| 在线修改并运行示例代码 | [在线 Playground](./playground/index.html?mode=editor){target="_blank"} |
| 排查安装、空白页、保存与数据问题 | [常见问题](./guide/troubleshooting) |

# 约定

「打印模板」指保存后可反复注入业务数据的整个文档，使用 `studio.document` 管理；「页面模板」指多个页面共用的页眉、页脚、背景，使用 `studio.template` 管理。

单位与坐标约定见[开发规范](./guide/conventions#单位与坐标)。

Playground 中的示例在线运行真实的库代码，行为与项目集成后一致。
