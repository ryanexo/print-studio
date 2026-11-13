# 插件与扩展

Lib 模式沿注册表扩展：自定义元素、解析器、命令与插件按注册机制接入，设计与输出实例分别装配。核心原则：**不硬编码元素类型分支，不绕过事件、命令、插件系统直连**。

## 扩展点选择

| 需求 | 扩展方式 |
| --- | --- |
| 新元素类型（HTML/PDF 输出 + 画布） | `ElementDefinition` 注册（`createStudio({ elements })` 或插件 `context.canvas.registerElement`） |
| 新输出格式 | `DocumentParser` 注册（`createStudio({ parsers })`） |
| 界面按钮 / 面板 / 命令 | 插件 `PluginDefinition` |
| 文案 | `createPluginLocale(id, messages)` |

## 自定义元素

```ts
import { defineElement, elementRegistry } from 'print-studio/core'

const watermark = defineElement({
  type: 'watermark', // 全局唯一标识
  label: '水印',
  icon: 'app',
  order: 90,
  defaultSize: { width: 80, height: 20 },
  createProps: () => ({ text: 'WATERMARK', color: '#cccccc' }),
  toHtml(ctx) {
    // 必须返回合法 XHTML 片段
    const { text, color } = ctx.props as { text: string; color: string }
    return `<div style="color:${color}">${text}</div>`
  },
  toPdf(ctx) {
    /* jsPDF 绘制；返回 void */
  },
})
```

两种装配方式：

```ts
// 1. 实例级：创建时传入
const studio = createPrintStudio({ elements: [watermark] })
const renderer = createPrintRenderer({ elements: [watermark] })

// 2. 插件内注册（可获得画布预览组件等视图能力）
const plugin = definePlugin({
  name: 'watermark-plugin',
  setup(ctx) {
    ctx.canvas.registerElement(watermarkWithPreview, { replace: true })
  },
})
```

`ElementDefinition` 完整能力：`createProps / normalizeProps / inspectorSections / toHtml / toPdf / measureSize / paginate / overflow / pointBased / inlineEditable / fileDrop / resolveBindings / getMinSize / getResources / worker` 等。核心字段说明见 [table 元素页](./element-table) 的能力清单。

::: warning
`toHtml` 返回值必须是合法 XHTML；`toPdf` 需自行处理旋转元素的光栅化（内置元素用 SVG foreignObject + Canvas，密度 `rasterPxPerMm`）。
:::

## 插件 PluginDefinition

```ts
import { definePlugin } from 'print-studio'

const myPlugin = definePlugin({
  name: 'order-tools',
  setup(ctx) {
    // ctx: PluginContext —— 命令、事件、画布、存储等扩展点
    ctx.registerCommand?.('order:export', async () => {
      /* 业务逻辑 */
    })
    return {
      dispose() {
        /* 清理监听与资源 */
      },
    }
  },
})

const studio = createPrintStudio({ pluginPolicy: { /* 装载策略 */ } })
studio.use(myPlugin)
studio.plugins.install(myPlugin) // 运行时装载
studio.plugins.enable / disable / uninstall / list / status
```

- 插件可用 `createSandboxedPlugin(options)` 隔离到 iframe 沙箱执行。
- 插件文案经 `createPluginLocale(id, messages)` 注册，作用域语言包随插件装载生效。
- 订阅了 `ctx.events` 底层总线的插件必须在 `dispose` 中解绑。
- 插件状态事件：`plugin:registered` / `plugin:disposed` / `plugin:state-changed`。

## SaaS 集成

`print-studio/saas` 提供后端集成插件：

```ts
import { createSaasClient, createSaasPlugin, createSaasTemplateProvider, SaasHttpError } from 'print-studio/saas'

const client = createSaasClient({ /* SaasClientOptions */ })
const plugin = createSaasPlugin(client, {
  templates: { /* 模板目录 */ },
  workspace: { /* 工作区策略 */ },
  exports: { /* 导出策略 */ },
})
```

`createSaasTemplateProvider` 供远程模板库使用；`SaasHttpError` 为 HTTP 失败异常类型。服务端部署形态（Node 输出服务）参考仓库 `server/` 示例——渲染管线是浏览器环境 API，不支持 Node SSR。
