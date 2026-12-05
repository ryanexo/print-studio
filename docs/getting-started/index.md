# 指南

Print Studio 把打印模板做成 JSON：可视化设计器负责编辑模板，业务页面在打印时注入订单数据。本指南覆盖从安装、嵌入业务系统到输出打印的完整路径，左侧目录即完整地图。

与在页面里手工拼 HTML 的普通打印组件相比，差异集中在四处：

| 普通打印组件 | Print Studio |
| --- | --- |
| 版式硬编码在页面里，改样式要发版 | 模板是 JSON，可视化编辑或代码生成，换版式不发版 |
| 表格跨页、多页续打要自己计算 | 内置循环区块、跟随块、表格跨页与附页、页面模板 |
| 依赖浏览器弹窗，用户手选打印机 | 浏览器直接预览打印；装 Desktop 后经 Bridge 静默直打指定打印机 |
| 各浏览器渲染样式不一 | 预览、打印、导出走同一条渲染管线，结果一致 |

## 选择接入路径

| 你要做什么 | 从哪里开始 |
| --- | --- |
| 在业务页面嵌入可视化设计器，编辑并保存模板 | [嵌入设计器](/integration/print-studio)、[Vue 3 组件集成](/integration/vue)，或跟做 [多框架接入实战](/integration/frameworks) |
| 已有模板 JSON，页面只负责渲染输出 | [纯输出运行时](/output/headless-printer)，不加载设计器 UI |
| 用户在浏览器里确认后打印 | [浏览器预览与打印](/output/preview-and-print)，无需桌面客户端 |
| 静默直打、指定打印机、追踪系统队列 | 安装 [Desktop](/integration/desktop)，网页通过 [Bridge](/integration/bridge) 提交任务 |
| 迁移 hiprint 存量模板 | 先用 [hiprint 在线转换](/integration/hiprint-converter)，再按 [hiprint 模板迁移](/integration/hiprint-migration) 核对转换结果 |
| 先验证完整业务流程再动手 | [生产打印工作台](/integration/example-web) |

预览、打印、HTML / PDF 导出共用同一条渲染管线：`input → 绑定求值与文档展开（循环/分页）→ HTML / PDF 解析器`，切换输出方式不需要改模板。

## 最小接入

安装后约 20 行代码即可挂载设计器并用订单数据打印：

```bash
pnpm add @printstack/print-studio
```

```ts
import { createDesigner } from '@printstack/print-studio'

const studio = createDesigner({ storage: false })

// 未传 initialDocument 时打开内置欢迎模板；业务中用
// studio.document.loadJson(templateJson) 载入服务端模板
await studio.mount({ el: '#print-designer' })

// 注入业务数据：预览与打印共用同一份 input
const input = { order: { number: 'SO-1001' } }
await studio.preview(input, { mode: 'designer' })
await studio.print(input)
```

完整可复制的工程文件见[快速开始](./quick-start)；输出选项（超时、目标打印机、批量导出）见[输出与打印](/output/preview-and-print)。

## 开始使用

1. [快速开始](./quick-start)：跑通第一个可运行示例。
2. [安装与环境配置](./installation)：环境要求、包导出入口与浏览器直连部署。
3. [完整接入流程](./workflow)：从模板和数据到预览、打印、导出与释放实例。
4. [核心概念与架构](./concepts)：模板与数据分离、渲染管线和实例生命周期。

## 文档地图

- **业务接入**：嵌入设计器、Vue 3 组件集成、多框架实战、hiprint 在线转换与模板迁移、Bridge / Desktop 桌面打印。
- **输出与打印**：浏览器打印、HTML / PDF 与批量导出、纯输出运行时、桌面桥接与自定义协议。
- **[进阶用法](/guide/advanced/)**：模板模型、数据绑定、分页机制、事件命令与插件扩展。
- **[核心特色功能](/features/)**：数据源、循环区块、跟随块、表格附页、分页布局与套打的使用专题。
- **[常见问题](/guide/faq/)**：按安装、集成、模板数据、输出分类的排查手册。
- **[API 参考](/api/)**：实例方法、参数、返回值与类型契约。
