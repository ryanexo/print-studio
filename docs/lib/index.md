# Print Studio：通过 facade 设计与打印

面向业务项目的代码调用指南。统一使用 `createPrintStudio()` 返回的 `studio` 完成文档、页面模板、页面、元素、数据绑定、动态布局、导入导出、预览与打印。Vue 项目可将同一个 `studio` 传给 `PrintDesigner`，让界面编辑与代码调用操作同一份文档。

已有打印模板、只需注入数据输出时，使用 `print-studio/runtime` 的 `createPrintRenderer()`。它不持有编辑文档，每次输出显式传入模板与数据。设计实例与纯输出实例的参数和生命周期分别说明。

## 从一个任务开始

| 想完成的工作 | 指南 |
| --- | --- |
| 创建第一份文档，绑定数据，输出 HTML | [安装与快速开始](./guide/getting-started) |
| 新建、保存、加载打印模板，配置数据源与表达式 | [文档与业务数据](./guide/document) |
| 创建、配置、复制、删除页面和元素，批量排版与撤销 | [页面与编辑操作](./guide/design-api) |
| 文本、图形、图片、码图、静态和动态表格 | [元素配置示例](./guide/elements) |
| 页眉页脚、继承、奇偶页、循环标签、跟随与分页 | [模板、循环与跟随](./guide/layout) |
| JSON / HTML / PDF、文件导入、预览、打印、批量输出 | [导入导出与打印](./guide/runtime) |
| 已有模板直接输出，无需编辑工作区 | [纯输出实例与迁移](./guide/renderer) |
| 在 Vue 中接入设计器和业务按钮 | [Vue 接入](./guide/designer) |
| 监听业务变化、接入错误提示、清理资源 | [事件](./guide/extensions)、[错误与生命周期](./guide/errors) |
| 从零制作含明细、签字区和标签的订单 | [完整订单 demo](./guide/recipe) |
| 查找 facade 的每个方法、参数和返回值 | [facade API 速查](./guide/api) |

## 约定

“打印模板”指保存后可反复注入业务数据的整个文档，使用 `studio.document` 管理；“页面模板”指多个页面共用的页眉、页脚、背景等，使用 `studio.template` 管理。

位置、宽高、边距、区块间距均为毫米（mm），字体大小为 pt，旋转为度。页面坐标从左上角开始。

所有读取的 `data` 都作为快照使用。更新通过 facade 方法提交；修改快照不会修改设计结果。查询缺失对象返回 `undefined`；持有的句柄在删除后，其 `data` 也可能为 `undefined`。加载另一份文档后重新查询句柄。

## 示例与文档验证

指南中的长示例直接引用 `examples/` 源码。它们从 `print-studio`、`print-studio/vue` 或 `print-studio/runtime` 公共入口导入，通过当前构建产物进行类型检查。接口地址是业务接入示意，需要替换为自己的服务。

```bash
pnpm docs:dev
pnpm docs:build
```

`docs:api` 构建库并检查示例类型；`docs:build` 还会构建文档站。站点只发布 facade 使用指南与人工整理的 API 速查。静态产物为 `docs/lib/.vitepress/dist/`。部署子路径时设置 `DOCS_BASE` 后重新构建。
