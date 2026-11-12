# 插件与自定义元素

<script setup>
import ExampleFrame from '../.vitepress/components/example-frame.vue'
</script>

需要属性字段、自定义分页、PDF 绘制、业务面板和布局规则的完整示例，继续阅读[属性、分页与面板扩展](./extension-contracts)。

本页面向已经跑通[快速开始](./getting-started)的包使用者。扩展从公共入口和实例配置接入，不需要导入仓库内部的 `@/designer/...`。

## 选择扩展点

| 目标 | 使用方式 |
| --- | --- |
| 监听文档或选区变化 | `studio.events.on`，见[事件](./extensions) |
| 业务按钮编辑文档 | 共用 `studio`，使用[工作区 API](./api) |
| 菜单、快捷键、组合命令 | `DesignerPlugin.setup(ctx)` 注册命令 |
| 新元素或替换已有类型 | 工作区创建时传入 `elements` |
| 替换 HTML / PDF 解析器或添加格式 | 创建时传入 `parsers`，或操作目标上下文的注册表 |
| 业务错误展示 | `studio.errors.addRule`，见[错误与告警](./errors) |

## 插件目录与职责

插件是通过宿主上下文安装的一组可卸载能力。项目源码按职责分为两类目录：

- `src/designer/plugins/`：设计器内置插件、插件管理器和扩展点实现，维护编辑器自身能力。
- `src/plugins/<name>/`：可选业务插件和外部服务集成。SaaS 插件位于 `src/plugins/saas/`，其中根目录放置客户端、插件实现和类型，`app/` 放置独立 Web 应用适配器与登录入口，`__tests__/` 放置就近测试。

业务插件通过公共插件契约访问宿主能力，不直接修改设计器内部 store。宿主可使用 `ctx.plugins.use(plugin)` 安装，并使用 `ctx.plugins.dispose(id)` 释放插件资源。

新增业务集成推荐实现 `PluginDefinition`：在 `manifest` 中声明标识、版本、API 版本和权限，在 `setup(ctx)` 中通过 `PluginContext` 注册命令、监听事件或接入文档服务。`DesignerPlugin` 用于内置插件及已有兼容实现，可以访问完整编辑器上下文。两类插件均由同一插件管理器管理生命周期。

目录归类不改变发布包入口：SaaS 仍可从 `print-studio/saas` 导入，也可使用根入口的 `createSaasClient`；宿主通过 `await studio.use(client)` 安装 SaaS 集成。

## 创建扩展文件

在业务项目创建 `src/customization.ts`：

<<< ../examples/customization.ts

插件注册菜单命令和快捷键，返回 `registerScoped` 的清理函数。卸载时只清理自身持有的定义并恢复被覆盖的定义。`enabled` 控制菜单禁用态，执行函数仍需检查业务条件。需要处理执行结果时使用 `ctx.commands.execute`；界面分发用 `dispatch`，失败语义见[命令与错误](./errors#命令-执行与界面分发)。

元素定义提供默认尺寸、属性、HTML 和 PDF 输出。这里使用固定色块避免引入复杂属性与绑定；有用户文本时必须进行 HTML 转义，`toHtml` 返回合法 XHTML 内部片段，定位与旋转由解析器处理。

## 接入 Vue 页面

在快速开始的页面中导入扩展，替换工作区创建配置并为设计器增加插件参数：

```ts
import { alignLeftPlugin, brandBlock } from './customization'

const studio = usePrintStudio({
  storage: false,
  elements: [brandBlock],
})
const plugins = [alignLeftPlugin]
const page = studio.page.active ?? studio.page.create()
page.elements.add({ type: brandBlock.type, x: 20, y: 60 })
```

```vue
<PrintDesigner :studio="studio" :plugins="plugins" />
```

保留页面已有的 `onSave` 等选项。设计器就绪后，编辑菜单会增加“业务向左对齐”，选中元素后可执行。色块可用于验证预览和 PDF 输出：

<ExampleFrame example="customization" title="插件与自定义元素演示" />

该定义未提供 Vue `previewComponent`，只演示注册和输出，不提供色块专属的画布预览。需要在设计器内完整编辑的新元素，还应提供预览组件和 `inspectorSections` 属性字段。纯输出实例不需要 Vue 预览组件。

## 上下文和资源所有权

`studio` 是业务 facade，提供 `studio.use(plugin)` 和 `studio.plugins` 生命周期管理接口，命令注册通过插件的 `setup(ctx)` 完成。已有外部上下文时也可用 `ctx.plugins.use(plugin)` 安装，用 `ctx.plugins.dispose(id)` 卸载。同标识插件重复安装会跳过。

传入 `PrintDesigner` 的插件在初始化时安装。外部工作区不会随组件卸载销毁，插件清理由所属上下文负责；插件需要更短生命周期时，由宿主显式卸载。不要假设更新 `plugins` prop 会热替换插件。

注册事件、命令、面板等能力时保存返回的清理函数，并在插件清理函数中释放。独立异步失败汇入 `ctx.errors.capture`，不要在插件中另建错误提示通道。

## 设计与输出实例分别注册

注册表按实例隔离。在设计器注册的业务元素不会自动进入另一个纯输出实例。两侧应复用同一份纯定义，并在各自创建时传入：

```ts
import { createPrintRenderer } from 'print-studio/runtime'
import { brandBlock } from './customization'

const renderer = createPrintRenderer({ elements: [brandBlock] })
```

自定义元素必须在加载包含该类型的文档前注册。反序列化可能跳过未注册类型，详见[纯输出渲染](./renderer)。如果自定义元素带 Vue 预览组件，纯输出侧使用不含组件的定义。

## 自定义解析器的边界

解析器实现根入口导出的 `DocumentParser` 契约，提供 `id/label/parse`。创建选项的同 ID 定义会替换内置解析器；内置输出 API 固定使用 `html` 与 `pdf`。新增其他 ID 不会自动增加 facade 方法或菜单，需要通过目标上下文的 `parsers` 调用，并注册相应命令。

独立解析器只消费文档，不依赖设计器或 Vue 组件。数据展开、分页与输出格式转换是不同阶段，自定义格式需要明确输入是否已经完成展开，不能把未解析模板当作最终输出文档。
