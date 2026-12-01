# 文档关联索引

本包公共能力或行为变更时，对照下表更新 `docs/` 对应页面（路径相对仓库根），遵循根 AGENTS.md 的增量更新规则；仅列与本包实现直接对应的页面。

## 实例与挂载

`createDesigner`、`DesignerOptions`、`attachDesigner`、mount / destroy 生命周期变更时：

- `docs/reference/studio.md` — createDesigner() API、选项、生命周期与挂载
- `docs/guide/getting-started.md` — 安装与最小示例
- `docs/guide/workflow.md` — 完整接入流程
- `docs/tutorial/create-studio.md` — 创建实例教程
- `docs/guide/introduction.md`、`docs/guide/capabilities.md`、`docs/index.md` — 能力概述变更时复核

## 文档模型与模板格式

Document / Page / Element 数据结构、模板 JSON、解析与校验变更时：

- `docs/reference/document.md` — studio.document
- `docs/reference/page.md` — studio.page
- `docs/reference/types.md` — 公开 TypeScript 类型
- `docs/reference/template-page.md` — 页面模板与布局扩展
- `docs/guide/template-format.md` — 模板格式与迁移
- `docs/tutorial/create-template.md`、`docs/tutorial/save-load.md`、`docs/tutorial/page-size.md` — 教程

## 内置元素

元素操作 API（新增、CRUD、批量操作）变更时：

- `docs/reference/element.md` — 元素操作 API
- `docs/tutorial/elements.md` — 绘制元素教程

单个内置元素的 schema、默认值或能力变更时，更新对应页面：

| 元素 | 页面 | 元素 | 页面 |
| --- | --- | --- | --- |
| text | `docs/reference/element-text.md` | image | `docs/reference/element-image.md` |
| rect | `docs/reference/element-rect.md` | barcode | `docs/reference/element-barcode.md` |
| ellipse | `docs/reference/element-ellipse.md` | qrcode | `docs/reference/element-qrcode.md` |
| line | `docs/reference/element-line.md` | table | `docs/reference/element-table.md` |

## 数据绑定

- `docs/reference/data-binding.md` — 数据源与数据绑定 API
- `docs/tutorial/data-binding.md` — 动态数据绑定教程

## 输出与渲染

预览、打印、导出（PDF / HTML）、`createPrinter`、批量输出变更时：

- `docs/reference/output.md` — 预览 / 打印 / 导出 API
- `docs/reference/renderer.md` — createPrinter()
- `docs/tutorial/preview.md`、`docs/tutorial/print.md`、`docs/tutorial/export.md`、`docs/tutorial/batch.md` — 教程

## 事件与命令

- `docs/guide/events.md` — 事件机制与订阅 API
- `docs/guide/commands.md` — 命令机制

## 插件与扩展

扩展点（元素、命令、事件、模板库、权限、locale、`createRemoteTemplateProvider` 等）变更时：

- `docs/reference/plugins.md` — 插件与扩展

## Vue 集成

`@printstack/print-studio/vue` 组件与 composable 变更时：

- `docs/reference/vue-designer.md` — Vue 组件与 useDesigner

## 模板转换器

- `docs/guide/template-converter.md` — 转换器目录与用法
- `docs/guide/template-converters/hiprint.md` — hiprint 转换规则（对应 `src/converters/hiprint`）

## 其他

- `docs/guide/concepts.md` — 核心概念与数据流变更时复核
- `docs/guide/conventions.md` — 单位、坐标等约定变更时复核
- `docs/guide/troubleshooting.md` — 常见问题（创建、挂载、渲染）成因变更时复核
- `docs/tutorial/style-layout.md`、`docs/tutorial/advanced.md` — 通用视觉字段或高级集成变更时复核
- `docs/examples/*.md` — 8 个业务案例均基于内置元素与输出 API，二者行为变更时复核
