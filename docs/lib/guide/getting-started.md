# 快速上手

<script setup>
import ExampleFrame from '../.vitepress/components/example-frame.vue'
</script>

从新的 Vue 3 项目开始，完成「看到设计器 → 编辑文本 → 保存与恢复模板 → 注入数据预览 → 打印」。不需要后端接口。想先在线体验可打开[示例练习](./playground)；界面区域见[设计器界面导览](./designer-tour)。非 Vue 宿主使用 [studio.mount({ el })](./mount-print-designer)，无需先创建 Vue 项目。

下面的演练场运行的就是本页最终文件，可直接编辑感受流程：

<ExampleFrame example="workspace" title="快速上手演示" />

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
pnpm add "C:/path/to/print-studio/dist/lib"
```

两种安装方式任选一种。库提供 ESM，示例面向浏览器环境。无需自行给工作区安装 Pinia 插件。安装环节的完整说明见[接入总览](./integration#安装)。

## 编写第一个设计器页面

将 `src/App.vue` 替换为以下完整文件：

若使用刚创建的 Vite 模板，删除 `src/main.ts` 中模板自带的 `import './style.css'`，避免演示页的居中与宽度样式影响设计器布局。库样式无需导入。

<<< ../examples/quick-start.vue

`usePrintStudio()` 在页面 setup 作用域中创建工作区，传给 `PrintDesigner` 后，代码和界面操作同一份文档。页面卸载时自动清理实例。设计器需要明确高度。

示例将模板保存在 localStorage 中。`storage: false` 关闭自动草稿，点击「保存模板」才调用 `onSave`。页面每次打开先创建初始文本，点击「恢复模板」加载上次手动保存的内容。服务器保存与初始化选项见[初始化工作区](./integration-studio)。

## 运行并验证

```bash
pnpm dev
```

打开终端显示的地址，应看到设计器和顶部业务按钮。

1. 在画布选中文本，通过属性面板修改文案或字号，应显示「未保存」。
2. 点击「保存模板」，状态变为「模板已保存」；刷新页面后点击「恢复模板」，应看到保存的内容。
3. 点击「预览」，输出应显示「您好，张女士」。关闭预览回到设计器。
4. 点击「打印」，浏览器应打开打印交互；调用返回不代表设备出纸成功。

画布中绑定变量以标签形式展示（如 `customer.name`），不显示花括号。设计时按示例数据预览需配置数据源 `sampleData` 并启用 `settings.previewWithData`，见[数据源与数据绑定](./data-binding)。

## 下一步

- 编辑页面、元素、选区与历史：[页面与元素](./design-api)
- 保存模板、声明数据源、使用实际数据：[文档操作](./document)与[数据源与数据绑定](./data-binding)
- 生成文件、处理告警、管理输出资源：[预览与打印](./integration-print)与[导出文件](./integration-export)
- Vue 获取规则：[usePrintStudio()](./use-print-studio)；组件配置：[PrintDesigner 组件](./print-designer)
- 遇到问题：[常见问题](./troubleshooting)
