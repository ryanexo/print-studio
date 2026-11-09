<script setup>
import ExampleFrame from '../.vitepress/components/example-frame.vue'
</script>

# 示例练习

无需安装项目即可运行当前版本的示例。每个容器是独立的 Vue 应用，使用构建后的 `print-studio` 公共入口；「重置运行状态」重新加载容器，「在新窗口练习」适合完整设计器。重置会丢弃未保存修改，手动保存的 localStorage 模板保留，方便练习恢复。

## 第一课：设计、保存和恢复

<ExampleFrame title="设计器首例" />

1. 在新窗口打开，选中画布中的文本，在属性面板修改内容。
2. 点击「保存模板」，确认未保存标记消失。
3. 再次修改文本，点击「恢复模板」，确认恢复保存时的内容。
4. 点击「预览」，确认输出使用客户名称替换绑定变量。关闭预览后继续编辑。

运行的就是[快速上手](./getting-started)中的完整文件，不需要业务服务：

<<< ../examples/quick-start.vue

## 第二课：修改打印数据并观察输出

<ExampleFrame example="output" title="打印数据与分页练习" />

依次选择空数组、长文本、跨页明细，点击「运行 HTML」。打印数据可以直接编辑为 JSON 对象；修改后再次运行。空数组不应出现 `undefined`；长文本按固定文本框换行，超出框高的内容不承诺自动分页；45 条明细应生成多页，包含首条和末条商品。

「打开预览 / 关闭预览」用于练习资源清理，「导出 PDF」用于检查实际文件。浏览器打印请在第一课的新窗口中调用，确认纸张、边距和字体；系统打印窗口仍需人工确认。

模板构建与边界数据共用以下源码：

<<< ../examples/output-cases.ts

## 案例目录

其余案例点击链接在新窗口运行；同一案例也嵌在对应指南页面内。

| 案例 | 入口 | 对应指南 |
| --- | --- | --- |
| 设计器首例 | `?example=workspace` | [快速上手](./getting-started)、[初始化工作区](./integration-studio) |
| 打印数据与分页 | `?example=output` | [预览与打印](./integration-print)、[导出文件](./integration-export) |
| 生成客户通知单 | `?example=code-first` | [文档操作](./document)、[createPrintStudio()](./create-print-studio) |
| 页面与元素操作 | `?example=studio` | [页面与元素](./design-api) |
| 内置元素一览 | `?example=elements` | [内置元素](./elements) |
| 数据源与绑定 | `?example=document` | [数据源与数据绑定](./data-binding) |
| 页面模板与循环标签 | `?example=layout` | [页面模板与布局](./layout) |
| 完整订单 | `?example=order` | [完整示例：订单](./recipe) |
| 纯输出渲染 | `?example=renderer` | [纯输出渲染](./renderer) |
| 事件日志 | `?example=events` | [事件](./extensions) |
| 命令式挂载 | `?example=mount` | [挂载设计器](./integration-mount)、[studio.mount() 与 mountPrintDesigner()](./mount-print-designer) |
| 分页色带与业务面板 | `?example=extension` | [属性、分页与面板扩展](./extension-contracts) |
| 插件与自定义元素 | `?example=customization` | [插件与自定义元素](./customization) |
| 设计器状态 | `?example=state` | [设计器状态与上下文](./designer-state)、[usePrintStudio()](./use-print-studio) |
| 错误与告警 | `?example=errors` | [错误与告警](./errors) |

此练习编辑的是打印数据，完整 TS / Vue 源码需在本地项目编辑。验收步骤见[浏览器验收](./browser-acceptance)。
