# Print Studio lib 模式 API

Print Studio 提供浏览器端打印文档设计、数据绑定、HTML / PDF 导出与浏览器打印。本文档面向通过库包接入的业务项目，所有示例使用包的公开导出。

## 公开入口

| 导入路径 | 职责 | 主要导出 |
| --- | --- | --- |
| `print-studio` | 独立打印运行时、异常运行时、常用公共类型 | `createPrintStudio`、`createErrorRuntime`、`trans`，以及 `PrintDocument`、`DocumentParser` 等类型 |
| `print-studio/core` | 文档工厂、元素注册表、完整文档模型与属性类型 | `createPage`、`createTemplate`、`createElement`、`deserializeDocument`、`DOCUMENT_VERSION`、`defineElement`、`ElementRegistry`、`elementRegistry`、`DesignerException` |
| `print-studio/vue` | Vue 设计器与编辑器上下文 | `PrintDesigner`、`createEditorContext`，以及 `EditorContext`、`DesignerPlugin`、`DesignerPresets`、`DocumentStorage` 类型 |
| `print-studio/style.css` | 设计器样式资源 | 在宿主入口显式导入 |

完整签名、参数、返回值与公开类型见 [API 参考](./api/)。参考内容从 lib 构建后的三个公开入口类型声明自动生成；`SignatureTypes` 分组补充签名引用的关联类型，用于说明参数与返回值，不代表这些类型可以按名称或内部路径导入。

::: tip 类型导出

主入口的 `ParserRegistry` 是 **type-only** 导出；不能从 `print-studio` 实例化它。使用 `studio.parsers` 访问实例注册表。`ElementDefinition` 从 `print-studio/core` 导入，插件相关类型从 `print-studio/vue` 导入。

:::

## 接入路线

::: warning 当前声明限制

当前 lib 产物中部分相对类型引用无法完整解析，例如生成参考中的 `createPrintStudio().elements` 可能显示为 `any`。实际对象的契约为 `ElementRegistry`，见 [core 注册表参考](./api/core/classes/ElementRegistry)；设计操作指南给出明确参数和返回类型。此限制来自现有声明产物，严格检查整个依赖声明（关闭 `skipLibCheck`）还可能遇到依赖库类型错误。

:::

- 仅生成输出：从[快速开始](./guide/getting-started)创建文档，使用[打印运行时](./guide/runtime)。
- 嵌入编辑界面：使用 [Vue 设计器](./guide/designer)，通过 `onSave` 接入业务保存。
- 编程完成设计：从[设计操作 API](./guide/design-api)查询创建、修改、复制、组合和持久化方法；直接运行[完整订单示例](./guide/recipe)。
- 配置所有内置元素：阅读[元素属性与表格](./guide/elements)，包括字体、图形、图片、码图、表头、合并、汇总与分页。
- 接入业务数据：阅读[文档模型与数据绑定](./guide/document)。
- 复用设计与组织动态布局：阅读[页面模板、循环区块与跟随区块](./guide/layout)。
- 添加行为或输出能力：阅读[插件与注册表扩展](./guide/extensions)。

库包输出为 ESM。打印运行时可以脱离设计器界面使用；图片、字体测量、PDF 与预览等路径仍需要浏览器 DOM / Canvas。Vue 是库包的 peer dependency，当前要求 `^3.5.0`。

## 设计能力索引

| 要完成的工作 | 使用入口 | 指南 |
| --- | --- | --- |
| 构建、加载、命名、保存文档，导入导出 JSON | `createPage` / `createElement` / `deserializeDocument`、`store.document` | [模型](./guide/document)、[文档生命周期](./guide/design-api#文档生命周期与-json-导入导出) |
| 页面尺寸、背景、边距、复制和删除 | `store.page` | [页面 API](./guide/design-api#页面创建配置和复制) |
| 元素增删、属性、绑定、几何和输出显隐 | `store.element` | [元素 API](./guide/design-api#元素创建查询和修改)、[全部内置属性](./guide/elements) |
| 移动、对齐、分布、叠放、跨页复制 | `store.element` / `store.clipboard` | [排版操作](./guide/design-api#对齐分布移动和层级) |
| 页眉页脚、继承、奇偶页、批量应用和解除 | `createTemplate`、`store.template` | [页面模板](./guide/layout#页面模板的创建继承与应用) |
| 数据源结构、示例数据、表达式、格式化、页码 | `store.dataSource`、`props` / `bindings` | [数据绑定](./guide/document) |
| 静态 / 动态表格、列宽、表头、边框、合并、合计和跨页 | 表格 `props` / `bindings.rows` | [表格](./guide/elements#表格属性类型) |
| 数组生成重复版式、标签网格、续页位置 | `store.repeatGroup` | [循环区块](./guide/layout#循环区块) |
| 正文或明细之后放签字区、跟随链 | `store.followBlock` | [跟随区块](./guide/layout#跟随区块) |
| 恢复设计、连续编辑提交 | `store.history` | [历史](./guide/design-api#历史与连续编辑) |
| 自定义元素、布局规则、输出格式 | 注册表、插件、`store.layout` | [扩展](./guide/extensions)、[布局规则](./guide/layout#自定义设计布局规则) |
| 生成 HTML、PDF、预览与浏览器打印 | `createPrintStudio`、`store.rendering` | [运行时](./guide/runtime) |

覆盖范围以功能是否参与设计产物构建为准。画布缩放、平移、吸附、参考线、工具切换与面板排列等仅用于编辑辅助，不作为专门的设计 API 教程；其公开签名仍可在生成参考中查询。

## 本地文档命令

在仓库根目录运行：

```bash
pnpm install --frozen-lockfile
pnpm docs:dev
```

| 命令                | 行为                                       |
| ------------------- | ------------------------------------------ |
| `pnpm docs:api`     | 构建 lib 与类型声明，重新生成 API Markdown |
| `pnpm docs:dev`     | 生成 API 后启动 VitePress 开发服务器       |
| `pnpm docs:build`   | 生成 API 并构建静态文档站                  |
| `pnpm docs:preview` | 预览已构建的文档站                         |

完成 lib 构建后，可执行 `pnpm exec tsc -p docs/lib/tsconfig.json --noEmit`，检查完整订单示例是否符合当前包的公开类型声明。示例源码位于 `docs/lib/examples/order.ts`，文档直接引用此文件，避免代码展示与可运行版本分离。

静态产物位于 `docs/lib/.vitepress/dist/`，与应用及库的 `dist/` 分开存放。部署到子路径时通过 `DOCS_BASE` 指定路径，例如 PowerShell：

```powershell
$env:DOCS_BASE = '/print-studio/'
pnpm docs:build
```

`docs/lib/api/` 为自动生成目录，不直接编辑，也不提交。公开 API 改动后重新执行 `pnpm docs:api`；开发服务器启动后不会自动重新生成类型参考。
