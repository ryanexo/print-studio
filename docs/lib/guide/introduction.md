# 简介

Print Studio 用于制作可编辑的打印模板，注入业务数据后生成 HTML、PDF，或调用浏览器预览与打印。提供可视化设计器与纯代码 API 两条路径：既可以让用户在设计器里编辑模板，也可以完全通过代码创建模板并输出。

组件接入基于 Vue 3，其他浏览器环境通过命令式 API 挂载。

## 三种使用形态

| 形态 | 入口 | 适用场景 |
| --- | --- | --- |
| 可视化编辑 | `usePrintStudio()` + `<PrintDesigner>` 或 `createPrintStudio()` + `studio.mount({ el })` | 让用户在设计器里编辑模板 |
| 代码编辑 + 输出 | `createPrintStudio()`（不挂载视图） | 业务代码创建 / 修改模板，直接输出 |
| 纯输出 | `createPrintRenderer()` | 已有模板 JSON，只注入数据输出 |

三种形态共用同一条渲染管线；形态之间只是「谁来创建模板、要不要视图」的差别。

## 创建方式

前两种形态都需要先创建 DesignStudio 实例。按宿主环境选择创建方式：

| 创建方式 | 来源 | 适用场景 |
| --- | --- | --- |
| `createPrintStudio(options?)` | `@printstack/print-studio` | 纯代码创建实例，拥有全部编辑与输出能力；需要界面时再调用 `studio.mount({ el })` 挂载 |
| `mountPrintDesigner(container, options?)` | `@printstack/print-studio/designer` | 非 Vue 宿主一次性挂载设计器：同步返回 `{ ready, studio, unmount }` 句柄，`ready` resolve 即界面与插件就绪；未传 `studio` 时自建实例，`unmount()` 时一并销毁 |
| `usePrintStudio()` + `<PrintDesigner>` | `@printstack/print-studio/vue` | Vue 组件树集成：组合式函数创建实例并随 Vue 作用域销毁自动清理，组件负责渲染视图与生命周期 |

三种方式得到同一套实例 API，差异只在生命周期归属：`createPrintStudio()` 由持有方自行 `dispose()`；`mountPrintDesigner()` 的生命周期跟随句柄；`usePrintStudio()` 跟随 Vue 作用域。详见 [Vue 集成](../reference/vue-designer)与 [createPrintStudio()](../reference/studio)。

## 按任务查找

| 任务 | 推荐入口 |
| --- | --- |
| 安装并运行第一个模板 | [快速开始](./getting-started) |
| 从零系统学习库集成 | [循序渐进教程](../tutorial/) |
| 只用代码完成「建模板 → 打印 → 导出」全流程 | [完整打印工作流](../workflow/) |
| 查询实例的方法、参数和返回值 | [createPrintStudio() 参考](../reference/studio) |
| 查询元素的属性（文本 / 表格 / 条形码等） | [内置元素](../reference/element-text) |
| 注入业务数据、格式化、循环明细 | [数据绑定](../reference/data-binding) |
| 预览窗口、打印行为与导出选项 | [预览 / 打印 / 导出](../reference/output) |
| 已有模板 JSON 直接输出，不加载编辑界面 | [createPrintRenderer](../reference/renderer) |
| 商品标签、快递面单等案例 | [业务案例](../examples/product-label) |
| 在线修改并运行示例代码 | [在线 Playground](../playground/index.html){target="_blank"} |
| 排查安装、空白页、保存与数据问题 | [常见问题](./troubleshooting) |

## 四个核心对象

| 对象 | 说明 | 常见操作 |
| --- | --- | --- |
| `studio` | DesignStudio 实例的业务操作入口 | `studio.document.loadJson(json)` |
| 打印文档 `PrintDocument` | 可保存为 JSON 的模板模型，含页面、元素与绑定配置 | `studio.document.data` 读取快照 |
| 打印数据 `input` | 本次输出的客户、订单、明细等数据 | `studio.preview({ customer: { name: '张女士' } })` |
| `PrintDesigner` | 连接实例的 Vue 可视化设计器组件 | `<PrintDesigner :studio="studio" />` |

「打印模板」是整个可复用文档；「页面模板」是页面共用的页眉、页脚、背景（`studio.template` 管理）。打印数据不会写回模板；HTML / PDF 是输出结果，不能当作可编辑 JSON 加载。

## 基本约定

- 位置、尺寸、边距单位 **mm**；字号 **pt**；旋转**度**；页面左上角为坐标原点，y 向下。
- `data` 是快照：修改快照不会编辑文档，更新必须走句柄或集合方法。
- 查询缺失对象返回 `undefined`；句柄在对象删除后其 `data` 也可能为 `undefined`；加载另一份文档后重新查询句柄。
- 模板渲染依赖浏览器环境，不支持 Node.js 服务端渲染（SSR）。
