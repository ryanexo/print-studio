# 文档关联索引

本包公共能力或行为变更时，对照下表更新 `docs/` 对应页面（路径相对仓库根），遵循根 AGENTS.md 的增量更新规则；仅列与本包实现直接对应的页面。

## 实例、安装与挂载

`createDesigner`、`DesignerOptions`、`attachDesigner`、mount / dispose 生命周期变更时：

- `docs/getting-started/index.md`、`docs/index.md` — 能力概述与使用形态变更时复核
- `docs/getting-started/installation.md` — 安装、浏览器产物与配置项默认值
- `docs/getting-started/quick-start.md` — 三种最小接入示例
- `docs/getting-started/workflow.md` — 完整接入流程
- `docs/api/designer.md` — 设计器实例 API、选项、生命周期、挂载与国际化

## 文档模型、页面与模板迁移

Document / Page / Element 数据结构、模板 JSON、解析与校验变更时：

- `docs/guide/advanced/document-and-pages.md` — 文档与页面管理
- `docs/guide/advanced/layout-and-pagination.md` — 页面模板、循环区块、跟随块与分页
- `docs/integration/hiprint-migration.md` — hiprint 模板迁移、模板格式与转换规则
- `docs/integration/hiprint-converter.md` — hiprint 模板在线转换工具
- `docs/api/document.md` — 文档管理 API
- `docs/api/page.md` — 页面管理 API
- `docs/api/data-and-layout.md` — 数据源、页面模板、循环区块与跟随块 API
- `docs/api/types.md` — 公开 TypeScript 类型定义

## 内置元素

元素操作 API（新增、CRUD、样式图层）变更时：

- `docs/guide/advanced/elements.md` — 九种内置打印元素与样式图层
- `docs/api/element.md` — 元素通用操作与钢笔几何辅助 API

单个内置元素的 schema、默认值或能力变更时，更新对应页面：

| 元素 | 页面 | 元素 | 页面 |
| --- | --- | --- | --- |
| text | `docs/api/elements/text.md` | image | `docs/api/elements/image.md` |
| rect | `docs/api/elements/rect.md` | barcode | `docs/api/elements/barcode.md` |
| ellipse | `docs/api/elements/ellipse.md` | qrcode | `docs/api/elements/qrcode.md` |
| line | `docs/api/elements/line.md` | table | `docs/api/elements/table.md` |
| pen-path | `docs/api/elements/pen-path.md` |  |  |

## 数据绑定

- `docs/guide/advanced/data-binding.md` — 数据源与动态绑定功能说明
- `docs/api/data-and-layout.md` — 数据源与绑定 API

## 输出与渲染

预览、打印、导出（PDF / HTML）、`createPrinter`、批量输出变更时：

- `docs/output/preview-and-print.md` — 浏览器预览与打印
- `docs/output/export-and-batch.md` — HTML / PDF 导出与批量输出
- `docs/output/headless-printer.md` — 纯输出运行时
- `docs/api/output.md` — 输出与渲染 API
- `docs/api/printer.md` — 纯输出打印器 API

## 事件与命令

- `docs/guide/advanced/events-and-commands.md` — 状态快照、事件目录与命令目录

## 插件与扩展

扩展点（元素、命令、事件、模板库、权限、locale、`createRemoteTemplateProvider` 等）变更时：

- `docs/guide/advanced/plugins-and-extensions.md` — 插件与自定义扩展功能说明
- `docs/api/plugins.md` — 插件与扩展接口 API

## Vue 集成

`@printstack/print-studio/vue` 组件与 composable 变更时：

- `docs/integration/vue.md` — Vue 3 组件集成说明
- `docs/api/vue.md` — Vue 集成接口与低阶挂载 API

## 概念、案例与排查

- `docs/getting-started/concepts.md` — 核心概念与数据流变更时复核
- `docs/examples/best-practices.md` — 单位、坐标、生命周期与错误处理约定变更时复核
- `docs/guide/faq/` — 安装、集成、模板数据与输出分类的排查手册，问题成因变更时复核对应条目
- `docs/examples/*.md` — 内置元素与输出 API 行为变更时复核对应案例
