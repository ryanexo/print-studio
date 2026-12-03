# API 参考

本模块按功能职责组织 Print Studio 生态（`@printstack/print-studio`、`@printstack/bridge`、`@printstack/protocol`）的全部公开 API、参数类型、默认值、返回值与异常说明。

## 按包入口速查

| 包与导出入口 | 主要职责 | 核心 API 参考 |
| --- | --- | --- |
| `@printstack/print-studio` | 设计器实例、挂载、插件、国际化、hiprint 迁移 | [设计器实例](./designer)、[文档管理](./document)、[页面管理](./page)、[元素通用操作](./element)、[输出与渲染](./output)、[插件与扩展接口](./plugins) |
| `@printstack/print-studio/printer` | 无编辑 UI 的纯输出打印器与 9 种内置元素 | [纯输出打印器](./printer)、[内置元素属性](./elements/text) |
| `@printstack/print-studio/core` | 框架无关文档模型、纯函数创建器、反序列化与类型 | [文档管理](./document)、[元素通用操作](./element)、[核心类型定义](./types) |
| `@printstack/print-studio/vue` | Vue 3 组件与组合式函数集成 | [Vue 集成接口](./vue) |
| `@printstack/bridge` / `/studio` | 桌面打印客户端 SDK、共享契约、宿主注册与 Studio 插件 | [桌面桥接接口](./bridge) |
| `@printstack/protocol` / `/node` | 双向 WebSocket RPC 协议层、扩展契约与 Node 适配器 | [通信协议接口](./protocol) |

## 按功能查找

### 核心设计与编辑

| 文档 | 说明 | 主要入口 |
| --- | --- | --- |
| [设计器实例](./designer) | 实例创建、选区、对齐编辑、撤销重做、状态快照、挂载与国际化 | `createDesigner()`、`studio.mount()` |
| [文档管理](./document) | 模板新建、重命名、加载、保存、序列化与反序列化 | `studio.document`、`deserializeDocument()` |
| [页面管理](./page) | 页面增删改、复制、活动页切换与纸张预设 | `studio.page`、`PAGE_PRESETS` |
| [元素通用操作](./element) | 元素集合 CRUD、图层排序、钢笔几何工具与纯函数创建 | `page.elements`、`createElement()` |
| [数据与布局](./data-and-layout) | 数据源、绑定表达式、页面模板、循环区块与跟随块 | `studio.dataSource` / `template` / `repeatGroup` / `followBlock` |

### 九种内置元素属性参考

| 元素           | 类型标识   | 文档                                 |
| -------------- | ---------- | ------------------------------------ |
| 文本元素       | `text`     | [文本元素](./elements/text)          |
| 矩形元素       | `rect`     | [矩形元素](./elements/rect)          |
| 圆形与椭圆元素 | `ellipse`  | [圆形与椭圆元素](./elements/ellipse) |
| 线条元素       | `line`     | [线条元素](./elements/line)          |
| 钢笔路径元素   | `pen-path` | [钢笔路径元素](./elements/pen-path)  |
| 图片元素       | `image`    | [图片元素](./elements/image)         |
| 条形码元素     | `barcode`  | [条形码元素](./elements/barcode)     |
| 二维码元素     | `qrcode`   | [二维码元素](./elements/qrcode)      |
| 表格元素       | `table`    | [表格元素](./elements/table)         |

### 输出、扩展与跨端通信

| 文档 | 说明 | 主要入口 |
| --- | --- | --- |
| [输出与渲染](./output) | 预览、打印、HTML/PDF 导出、字体资源与只读预览挂载 | `studio.preview()` / `print()` / `toHTML()` / `toPDF()` |
| [纯输出打印器](./printer) | 脱离编辑器的轻量渲染与打印目标类型扩展 | `createPrinter()`、`PrintTargetTypes` |
| [Vue 集成接口](./vue) | Vue 组件 Props / 事件 / ref 及低阶挂载 API | `useDesigner()`、`<PrintDesigner>`、`attachDesigner()` |
| [插件与扩展接口](./plugins) | 自定义元素、插件清单与权限、`PluginContext` 与远程模板库 | `defineElement()`、`definePlugin()`、`createRemoteTemplateProvider()` |
| [桌面桥接接口](./bridge) | 网页端桌面打印 SDK、参数、任务状态、错误码与 Studio 插件 | `createPrintClient()`、`createPrintPlugin()` |
| [通信协议接口](./protocol) | Protocol v1 客户端、服务端、契约校验与 Node 适配器 | `Client`、`Server`、`createWebSocketServer()` |
| [核心类型定义](./types) | 文档、页面、元素、数据源与存储契约 TypeScript 类型 | `PrintDocument`、`PageNode`、`ElementNode` 等 |
