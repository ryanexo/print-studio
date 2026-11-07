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

::: warning 当前声明限制

当前 lib 产物中的部分相对类型导入无法完整解析，例如 `createPrintStudio()` 返回值中的 `elements` 在生成参考中可能显示为 `any`。其运行时对象为 `ElementRegistry`，方法见 `core` 入口参考与注册表扩展指南。该问题来自现有库声明，不表示该 API 没有类型契约。

:::

## 接入路线

- 仅生成输出：从[快速开始](./guide/getting-started)创建文档，使用[打印运行时](./guide/runtime)。
- 嵌入编辑界面：使用 [Vue 设计器](./guide/designer)，通过 `onSave` 接入业务保存。
- 接入业务数据：阅读[文档模型与数据绑定](./guide/document)。
- 添加行为或输出能力：阅读[插件与注册表扩展](./guide/extensions)。

库包输出为 ESM。打印运行时可以脱离设计器界面使用；图片、字体测量、PDF 与预览等路径仍需要浏览器 DOM / Canvas。Vue 是库包的 peer dependency，当前要求 `^3.5.0`。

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

静态产物位于 `docs/lib/.vitepress/dist/`，与应用及库的 `dist/` 分开存放。部署到子路径时通过 `DOCS_BASE` 指定路径，例如 PowerShell：

```powershell
$env:DOCS_BASE = '/print-studio/'
pnpm docs:build
```

`docs/lib/api/` 为自动生成目录，不直接编辑，也不提交。公开 API 改动后重新执行 `pnpm docs:api`；开发服务器启动后不会自动重新生成类型参考。
