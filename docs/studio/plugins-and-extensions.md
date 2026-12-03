# 插件与自定义扩展

Print Studio 的元素、解析器、命令、面板、工具提示、打印目标、国际化文案和模板库全部通过注册表与插件契约扩展。无需修改内核代码，即可为业务系统定制专属打印设计器。

## 扩展方式选型

| 扩展需求 | 扩展入口 | 关键 API |
| --- | --- | --- |
| 新增自定义打印元素（画布 + HTML + PDF） | 元素注册表 / 共享资源包 | `defineElement()` + `resources` 或插件 `ctx.canvas.registerElement()` |
| 新增输出格式（如自定义指令 / ZPL） | 解析器注册表 | `createDesigner({ parsers })` / `createPrinter({ parsers })` |
| 扩展界面面板、按钮、菜单、快捷键与命令 | 插件系统 | `definePlugin()` + `studio.use()` |
| 接入企业远程模板库（浏览 / 选用 / 上传 / 更新） | 模板库 Provider | `createRemoteTemplateProvider()` + `ctx.templateLibrary.register()` |
| 扩展桌面或自定义打印目标 | 打印目标扩展点 | `designer.print.targets` / `createPrinter({ printTargets })` |
| 注册全局或插件级多语言文案 | 国际化运行时 | `registerLocaleMessages()` / `createPluginLocale()` |

## 自定义元素并共享给设计器与打印器

使用 `defineElement()` 定义元素后，将其封装为 `PluginResources` 同时传给 `createDesigner({ resources })` 与 `createPrinter({ resources })`，保证编辑与无界面输出行为一致：

```ts
import { createDesigner } from '@printstack/print-studio'
import { defineElement } from '@printstack/print-studio/core'
import { createPrinter } from '@printstack/print-studio/printer'
import type { PluginResources } from '@printstack/print-studio'

const watermarkElement = defineElement({
  type: 'watermark',
  label: '水印',
  icon: 'app',
  order: 90,
  defaultSize: { width: 80, height: 20 },
  createProps() {
    return { text: '机密文件', color: '#cccccc' }
  },
  toHtml(ctx) {
    // 必须返回合法 XHTML 片段，便于 PDF 光栅化旋转元素
    const text = String(ctx.props.text ?? '')
    const color = String(ctx.props.color ?? '#cccccc')
    return `<div style="color:${color};font-size:14pt;font-weight:700">${text}</div>`
  },
  async toPdf(ctx) {
    await ctx.draw.text({
      x: ctx.node.x,
      y: ctx.node.y,
      width: ctx.node.width,
      height: ctx.node.height,
      text: String(ctx.props.text ?? ''),
      color: String(ctx.props.color ?? '#cccccc'),
      fontFamily: 'Microsoft YaHei',
      fontSizePt: 14,
      fontWeight: 700,
      align: 'left',
      verticalAlign: 'top',
      lineHeight: 1.2,
      letterSpacingPt: 0,
    })
  },
})

const sharedResources: PluginResources[] = [
  { elements: () => [watermarkElement] },
]

const studio = createDesigner({ storage: false, resources: sharedResources })
const printer = createPrinter({ resources: sharedResources })
```

::: warning XHTML 与旋转绘制约束
`toHtml()` 必须返回标签闭合、属性引号完整的合法 **XHTML** 片段：PDF 解析器会通过 SVG `foreignObject` 光栅化该片段以支持旋转元素。`toPdf()` 仅在元素未旋转时调用，旋转由解析器统一处理。
:::

## 编写与安装业务插件

业务插件通过 `definePlugin()` 声明包含 `apiVersion`、`id`、`version` 和最小必要 `permissions` 的清单；访问未声明权限的 `ctx` 能力会直接抛出异常。在 `setup(ctx)` 中返回清理函数，插件停用或卸载时会按逆序自动清理。

```ts
import { createDesigner, definePlugin } from '@printstack/print-studio'

const orderToolsPlugin = definePlugin({
  manifest: {
    apiVersion: '1.0',
    id: 'my-company:order-tools',
    version: '1.0.0',
    permissions: ['commands', 'events'],
  },
  setup(ctx) {
    const offSelection = ctx.events.on('selection:changed', ({ ids }) => {
      console.log('当前选中元素数：', ids.length)
    })

    ctx.commands.register({
      id: 'my-company.order.inspect',
      title: '检查订单模板',
      group: 'help',
      run: () => {
        console.log('触发订单模板检查')
      },
    })

    return () => {
      offSelection()
    }
  },
})

const studio = createDesigner({ storage: false })
await studio.use(orderToolsPlugin)
```

需要隔离不可信第三方插件时，可使用 `createSandboxedPlugin({ manifest, url, timeoutMs? })` 将插件运行在 opaque-origin iframe 沙箱中（`url` 必须为 HTTP(S) 模块地址）。

## 在线演示

<CodeDemo id="customization" title="插件注册自定义元素与菜单命令演示" :height="640" />

<CodeDemo id="extension" title="自定义分页色带与业务停靠面板演示" :height="640" />

## 接入远程模板库

在插件 `setup(ctx)` 中结合 `createRemoteTemplateProvider()` 与 `ctx.templateLibrary.register()`，可将公司服务端模板中心接入设计器「文件 > 模板库」（需声明 `'templates'` 权限）：

```ts
import {
  createDesigner,
  createRemoteTemplateProvider,
  definePlugin,
} from '@printstack/print-studio'

export function createCompanyTemplatePlugin(token: string) {
  return definePlugin({
    manifest: {
      apiVersion: '1.0',
      id: 'my-company:remote-templates',
      version: '1.0.0',
      permissions: ['templates'],
    },
    setup(ctx) {
      return ctx.templateLibrary.register(
        createRemoteTemplateProvider({
          id: 'my-company:remote',
          title: () => '公司模板库',
          manifestUrl: '/api/templates/manifest.json',
          headers: { Authorization: `Bearer ${token}` },
        }),
      )
    },
  })
}

const studio = createDesigner({ storage: false })
await studio.use(createCompanyTemplatePlugin('your-auth-token'))
```

需要支持把当前模板新建、更新或删除回写到业务系统时，可直接实现 `TemplateLibraryProvider` 契约，详见 [插件与扩展 API](/api/plugins#远程模板库)。

## 国际化与多语言扩展

Print Studio 全局共享一套语言状态，默认简体中文（`'zh-CN'`）。

- **应用级语言包**：通过 `registerLocaleMessages()` 注册，调用 `await setLocale('en-US')` 切换所有设计器和打印器语言；需要异步加载器与持久化存储时调用 `configureAppI18n()` 与 `restoreLocale()`。
- **插件级命名空间语言包**：使用 `createPluginLocale(pluginId, messages)` 创建并在插件 `setup` 中通过 `ctx.locales.register()` 注册（需 `'locales'` 权限），随插件停用或卸载自动释放。

```ts
import { registerLocaleMessages, setLocale } from '@printstack/print-studio'

const unregister = registerLocaleMessages({
  'en-US': {
    app: { app: { browserTitle: 'Print Studio' } },
  },
})

await setLocale('en-US')
// 不再需要时移除该语言包贡献：
unregister()
```

## 限制与注意事项

- 权限清单必须按需显式声明，例如 `ctx.canvas.registerElement()` 需要同时声明 `'canvas'` 与 `'document:write'`；注册打印目标需要 `'printing'`；注册面板与教程目标需要 `'panels'`。
- 自定义文本类元素若依赖特定字体，应实现 `getResources()` 返回所需 `FontRequest[]`，并在宿主侧通过 `rendering.fonts` 提供字体 URL。
- 详细扩展接口、全部权限枚举与 `PluginContext` 成员清单见 [插件与扩展 API](/api/plugins)。
