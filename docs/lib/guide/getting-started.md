# 安装与快速开始

希望先看到运行结果，可直接打开[示例练习](./playground)；界面区域见[设计器区域与操作](./designer-tour)。

本页从新的 Vue 3 项目开始，完成“看到设计器 → 编辑文本 → 保存与恢复模板 → 注入数据预览 → 打印”。不需要后端接口。入口区别见[简介与入口选择](./introduction)。

## 创建 Vue 项目

准备当前 Vite 支持的 Node.js 和 pnpm，在终端运行：

```bash
pnpm create vite print-demo --template vue-ts
cd print-demo
pnpm install
```

已有 Vue 3.5+ 项目可跳过本步。以下使用组合式 API 和 `<script setup>`。

## 安装库

在可获取 `print-studio` 包的项目中安装库；Vue 已作为库的运行时依赖自动安装，Vue 宿主使用兼容的 3.5+ 版本：

```bash
pnpm add print-studio
```

仓库源码不代表已经发布 npm 包。若包源中没有此包，在 Print Studio 仓库执行 `pnpm install`、`pnpm build:lib`，再回到业务项目安装本地产物，路径替换为实际绝对路径：

```bash
pnpm add "C:/path/to/ryan-printer/dist/lib"
```

两种安装方式任选一种。库提供 ESM，示例面向浏览器环境。无需自行给工作区安装 Pinia 插件。

非 Vue 宿主可直接使用[命令式挂载](./designer#命令式挂载)，无需先创建 Vue 项目。

## 编写第一个设计器页面

将 `src/App.vue` 替换为以下完整文件：

若使用刚创建的 Vite 模板，删除 `src/main.ts` 中模板自带的 `import './style.css'`，避免演示页的居中与宽度样式影响设计器布局。保留下面示例中的库样式导入。

<<< ../examples/quick-start.vue

`usePrintStudio()` 在页面 setup 作用域中创建工作区，传给 `PrintDesigner` 后，代码和界面操作同一份文档。页面卸载时自动清理实例。设计器需要明确高度，样式导入一次。

示例将模板保存在 localStorage 中。`storage: false` 关闭自动草稿，点击“保存模板”才调用 `onSave`。页面每次打开先创建初始文本，点击“恢复模板”加载上次手动保存的内容。服务器保存见[文档与数据](./document)。

## 运行并验证

```bash
pnpm dev
```

打开终端显示的地址，应看到设计器和顶部业务按钮。

1. 在画布选中文本，通过属性面板修改文案或字号，应显示“未保存”。
2. 点击“保存模板”，状态变为“模板已保存”；刷新页面后点击“恢复模板”，应看到保存的内容。
3. 点击“预览”，输出应显示“您好，张女士”。关闭预览回到设计器。
4. 点击“打印”，浏览器应打开打印交互；调用返回不代表设备出纸成功。

画布默认显示绑定表达式。设计时数据预览需配置数据源 `sampleData` 并启用 `settings.previewWithData`，见[文档与业务数据](./document)。

继续学习[页面与编辑操作](./design-api)、[文档与业务数据](./document)和[输出与打印](./runtime)。Vue 获取规则见 [usePrintStudio](./use-print-studio)，组件配置见 [PrintDesigner](./designer)。遇到问题可查[常见问题](./troubleshooting)。

## 另一条路径：只用代码设计

无需可视化设计器时，从[用代码设计第一份文档](./code-first)开始，使用 [createPrintStudio](./create-print-studio) 创建并管理独立工作区。

已有模板，只需注入数据输出时使用[纯输出实例](./renderer)。综合练习见[完整订单示例](./recipe)。
