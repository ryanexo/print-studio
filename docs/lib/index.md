---
layout: home

hero:
  name: Print Studio
  text: Lib 模式开发文档
  tagline: 纯代码集成浏览器端打印能力——创建模板、绑定数据、预览、打印、导出 HTML / PDF，全程不依赖设计器界面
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

features:
  - icon: 🧭
    title: 渐进式教程
    details: 从创建工作区到批量导出，12 课循序渐进，每课均可在 Playground 中直接修改运行。
    link: ./tutorial/
    linkText: 开始学习
  - icon: 🖨️
    title: 完整打印工作流
    details: 创建实例 → 模板 → 元素 → 绑定 → 预览 → 打印 → 导出，一条主线讲透五种输出形态。
    link: ./workflow/
    linkText: 完整工作流
  - icon: 📚
    title: 结构化 API 参考
    details: DesignStudio 全部成员、八种内置元素 props、输出选项与事件目录，参数表 + TypeScript 定义。
    link: ./reference/studio
    linkText: 查询 API
  - icon: ⚡
    title: 可交互 Playground
    details: Monaco 编辑器 + iframe 沙箱运行真实 print-studio 产物，实时预览、控制台、持久化与示例切换。
    link: ./playground/index.html?mode=editor
    linkText: 打开编辑器
  - icon: 🔗
    title: 数据绑定与批量
    details: 表达式与结构化绑定注入业务数据，循环区块平铺标签，表格跨页与补空行。
    link: ./reference/data-binding
    linkText: 数据绑定
  - icon: 🧩
    title: 业务案例库
    details: 商品标签、快递面单、销售订单、出入库单、多页报表等 8 个完整案例，代码即拷即用。
    link: ./examples/product-label
    linkText: 浏览案例
---

# 从一个任务开始

| 想完成的工作 | 推荐入口 |
| --- | --- |
| 安装并跑通第一个模板 | [快速开始](./guide/getting-started) |
| 从零系统学习 Lib 模式 | [循序渐进教程](./tutorial/) |
| 只用代码完成「建模板 → 打印 → 导出」全流程 | [完整打印工作流](./workflow/) |
| 查找工作区某个方法、参数和返回值 | [API 参考](./reference/studio) |
| 查看某种元素的属性（文本 / 表格 / 条码…） | [内置元素](./reference/element-text) |
| 注入业务数据、格式化、循环明细 | [数据绑定](./reference/data-binding) |
| 浏览器打印对话框与静默输出配置 | [预览 / 打印 / 导出](./reference/output) |
| 已有模板 JSON 直接输出，不挂设计器 | [createPrintRenderer](./reference/renderer) |
| 商品标签、快递面单等现成案例 | [业务案例](./examples/product-label) |
| 改代码看效果的沙箱环境 | [在线 Playground](./playground/index.html?mode=editor) |
| 排查安装、空白页、保存与数据问题 | [常见问题](./guide/troubleshooting) |

## 约定

「打印模板」指保存后可反复注入业务数据的整个文档，使用 `studio.document` 管理；「页面模板」指多个页面共用的页眉、页脚、背景，使用 `studio.template` 管理。

位置、宽高、边距、区块间距均为毫米（mm），字体大小为 pt，旋转为度，页面坐标从左上角开始。

Playground 中的代码运行在 iframe 沙箱内、加载真实 `print-studio` 构建产物，与项目集成后的行为一致。
