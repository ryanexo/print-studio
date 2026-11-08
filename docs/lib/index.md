# Print Studio：从模板设计到业务打印

直接运行[示例练习](./guide/playground)，或先看[设计器区域与操作](./guide/designer-tour)。当前版本与验证范围见[版本与迁移](./guide/compatibility)。

通过可视化设计器或代码制作打印模板，注入业务数据，生成 HTML / PDF 并预览、打印。从零接入推荐先读[简介与入口选择](./guide/introduction)，再运行[快速开始](./guide/getting-started)。

Vue 页面通常使用 `usePrintStudio()` 获取工作区；由业务模块持有或通过代码设计时使用 `createPrintStudio()` 创建独立工作区。二者返回相同的业务操作入口，分别提供[工厂文档](./guide/create-print-studio)和[组合式函数文档](./guide/use-print-studio)。已有模板只需输出时使用 [createPrintRenderer](./guide/renderer)。

## 从零学习

1. [简介与入口选择](./guide/introduction)：理解工作区、文档、业务数据和运行环境。
2. [安装与快速开始](./guide/getting-started)：创建 Vue 项目，看到设计器，完成保存、恢复和首次打印。
3. [页面与编辑操作](./guide/design-api)：编辑页面、元素、选区与历史。
4. [文档与业务数据](./guide/document)：保存模板，声明数据源，使用实际数据。
5. [导出、预览与打印](./guide/runtime)：生成文件、处理告警、管理输出资源。

如果希望直接用代码生成模板，从[用代码设计第一份文档](./guide/code-first)开始。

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
| 在非 Vue 宿主挂载设计器、读取状态并管理卸载 | [命令式挂载](./guide/designer#命令式挂载) |
| 添加菜单、快捷键、自定义元素与输出能力 | [插件与自定义元素](./guide/customization) |
| 监听业务变化、接入错误提示、清理资源 | [事件](./guide/extensions)、[错误与生命周期](./guide/errors) |
| 从零制作含明细、签字区和标签的订单 | [完整订单 demo](./guide/recipe) |
| 查找工作区的每个方法、参数和返回值 | [工作区 API 速查](./guide/api) |
| 排查安装、界面空白、保存、数据和实例销毁问题 | [常见问题](./guide/troubleshooting) |

## 约定

“打印模板”指保存后可反复注入业务数据的整个文档，使用 `studio.document` 管理；“页面模板”指多个页面共用的页眉、页脚、背景等，使用 `studio.template` 管理。

位置、宽高、边距、区块间距均为毫米（mm），字体大小为 pt，旋转为度。页面坐标从左上角开始。

所有读取的 `data` 都作为快照使用。更新通过 facade 方法提交；修改快照不会修改设计结果。查询缺失对象返回 `undefined`；持有的句柄在删除后，其 `data` 也可能为 `undefined`。加载另一份文档后重新查询句柄。

主要长示例引用独立源码并经过类型检查。快速开始不需要后端；其他示例中的业务接口需要替换为自己的服务。仓库维护者可查[文档站维护](./guide/maintenance)与[文档评估](./guide/documentation-review)。
