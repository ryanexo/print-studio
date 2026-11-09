---
layout: home

hero:
  name: Print Studio
  text: 打印模板设计器
  tagline: 可视化设计打印模板，注入业务数据，输出 HTML / PDF 并预览、打印
  actions:
    - theme: brand
      text: 快速上手
      link: ./guide/getting-started
    - theme: alt
      text: 接入总览
      link: ./guide/integration
    - theme: alt
      text: 在线体验
      link: ./guide/playground

features:
  - icon: 🎨
    title: 可视化设计器
    details: Vue 组件或命令式挂载，页面、元素、参考线、撤销历史与数据预览开箱即用。
    link: ./guide/integration-mount
    linkText: 挂载设计器
  - icon: 🔗
    title: 数据绑定
    details: 数据源声明结构，表达式与结构化绑定注入业务数据，循环与跟随处理明细和签字区。
    link: ./guide/data-binding
    linkText: 数据源与绑定
  - icon: 🖨️
    title: 预览与打印
    details: 注入本次数据调用浏览器预览与打印，全屏或嵌入容器，支持取消与超时控制。
    link: ./guide/integration-print
    linkText: 预览与打印
  - icon: 📄
    title: HTML / PDF 导出
    details: 生成独立 HTML 与 PDF Blob，字体自动收集嵌入，旋转元素光栅化，批量输出。
    link: ./guide/integration-export
    linkText: 导出文件
  - icon: 🧩
    title: 可扩展
    details: 自定义元素、解析器、命令与插件按注册表扩展，设计与输出实例分别装配。
    link: ./guide/customization
    linkText: 插件与自定义元素
  - icon: ⚙️
    title: 纯输出渲染
    details: 已有模板不挂设计器，createPrintRenderer 注入数据直接输出。
    link: ./guide/renderer
    linkText: 纯输出渲染
---

# 从一个任务开始

| 想完成的工作 | 指南 |
| --- | --- |
| 安装、初始化、挂载、预览、打印的完整接入流程 | [接入总览](./guide/integration) |
| 创建第一份文档，绑定数据，输出 HTML | [快速上手](./guide/getting-started) |
| 新建、保存、加载打印模板 | [文档操作](./guide/document) |
| 创建、配置、复制、删除页面和元素，批量排版与撤销 | [页面与元素](./guide/design-api) |
| 文本、图形、图片、码图、静态和动态表格 | [内置元素](./guide/elements) |
| 页眉页脚、继承、奇偶页、循环标签、跟随与分页 | [页面模板与布局](./guide/layout) |
| JSON / HTML / PDF、文件导入、预览、打印、批量输出 | [导出文件](./guide/integration-export) |
| 已有模板直接输出，无需编辑工作区 | [纯输出渲染](./guide/renderer) |
| 在 Vue 中接入设计器和业务按钮 | [挂载设计器](./guide/integration-mount) |
| 监听业务变化、接入错误提示、清理资源 | [事件](./guide/extensions)、[错误与告警](./guide/errors) |
| 从零制作含明细、签字区和标签的订单 | [完整示例：订单](./guide/recipe) |
| 查找工作区的每个方法、参数和返回值 | [DesignStudio 实例](./guide/api) |
| 排查安装、界面空白、保存、数据和实例销毁问题 | [常见问题](./guide/troubleshooting) |

## 约定

「打印模板」指保存后可反复注入业务数据的整个文档，使用 `studio.document` 管理；「页面模板」指多个页面共用的页眉、页脚、背景等，使用 `studio.template` 管理。

位置、宽高、边距、区块间距均为毫米（mm），字体大小为 pt，旋转为度。页面坐标从左上角开始。

所有读取的 `data` 都作为快照使用。更新通过 facade 方法提交；修改快照不会修改设计结果。查询缺失对象返回 `undefined`；持有的句柄在删除后，其 `data` 也可能为 `undefined`。加载另一份文档后重新查询句柄。

主要长示例引用独立源码并经过类型检查，多数指南页提供可运行的 Playground。快速上手不需要后端；其他示例中的业务接口需要替换为自己的服务。
