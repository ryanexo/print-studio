# createPrintStudio()

<script setup>
import ExampleFrame from '../.vitepress/components/example-frame.vue'
</script>

创建一个独立编辑工作区，返回 `DesignStudio`。适合代码设计模板、业务模块持有工作区，以及跨组件或路由保留编辑状态。

## 导入与签名

```ts
import { createPrintStudio } from 'print-studio'
import type { DesignStudio, PrintStudioOptions } from 'print-studio'

// createPrintStudio(options?: PrintStudioOptions): DesignStudio
```

每次调用都创建独立运行时，文档、历史、事件和注册表按实例隔离。不会复用 Vue 注入的上下文。返回类型也可写为根入口导出的 `PrintStudio`，它是 `DesignStudio` 的别名。

## 最小示例

<<< ../examples/code-first.ts

在浏览器中调用 `createNoticeHtml()`，结果的 `html` 包含注入的客户名，`warnings` 提供输出告警。纯 HTML / PDF 生成任务结束后使用 `finally` 释放工作区。

<ExampleFrame example="code-first" title="createPrintStudio 演示" />

## 选项

| 选项 | 类型 | 默认与生效方式 |
| --- | --- | --- |
| `initialDocument` | `PrintDocument` | 可选；优先作为初始文档，经反序列化加载 |
| `createDocument` | `() => PrintDocument` | 缺省创建含一个页面和空白页面模板的文档；用于初始回退及后续 `document.create()` |
| `defaultElementType` | `string` | `'text'`；`elements.add()` 省略 `type` 时使用 |
| `onSave` | `(document: PrintDocument) => Promise<void>` | 无；`document.save()` 调用它，成功后更新保存基准 |
| `storage` | `false` 或 `DocumentStorage` | `false`；启用后同步读取草稿，修改后约 600ms 延迟写入 |
| `errors` | `ErrorRuntime` | 创建独立错误运行时；详见[错误处理](./errors) |
| `rendering` | `{ fonts?: PrintFont[]; worker?: boolean; workerTimeoutMs?: number }` | 字体默认不配置；`worker: false`、`workerTimeoutMs: 60000`；Worker 超时必须是有限正数 |
| `elements` | `ElementDefinition[]` | 可选；追加自定义元素，同 `type` 覆盖内置定义 |
| `parsers` | `DocumentParser<unknown, unknown>[]` | 可选；追加解析器，同 `id` 覆盖内置定义 |

`PrintDocument`、`DocumentStorage`、`PrintStudioOptions` 可从根入口导入；`ElementDefinition` 从 `print-studio/core` 导入，`DocumentParser` 从根入口导入。

`PrintFont` 从根入口导入，包含必填的 `family/url` 和可选的 `style/weight` 字符串。`rendering.fonts` 为输出提供字体源，不会自动修改元素的 `fontFamily`，也不替代设计器画布的字体 CSS。字体配置与加载规则见[字体与资源准备](./integration-export#字体与资源准备)。

初始文档按 `initialDocument` → 配置的 `storage` 草稿 → `createDocument()` 顺序选择。草稿缺失或读取失败时回退到文档工厂，恢复失败会汇入错误运行时。`initialDocument` 优先时不会读取草稿。

`createDocument` 应每次返回新的有效文档，并包含至少一个页面。当前 `document.create()` 会清空工厂返回值中首个页面的元素并重置该页名称；需要完整恢复预制模板时使用 `document.load()`，不要将工厂当成加载模板的替代品。

`storage` 是本地草稿策略，`onSave` 是显式业务保存，两者分别配置。`storage: false` 不会禁用 `onSave`；导出 JSON 不会清除 `dirty`。完整示例见[文档操作](./document)。

## 返回值

返回的 `studio` 可立即编辑文档和生成输出，无需挂载 `PrintDesigner`。完整业务方法见[工作区 API](./api)。

工厂只创建工作区；需要界面时调用 `studio.mount({ el })`（Vue 组件方式传给 `PrintDesigner`），挂载方法与选项见 [studio.mount() 与 mountPrintDesigner()](./mount-print-designer)：

```ts
const ps = createPrintStudio({ storage: false })
await ps.mount({ el: '#designer' })
```

创建时的选项不会随外部对象变化自动更新，后续加载文档使用 `studio.document.load/loadJson`。

## 生命周期与 Vue 集成

调用方拥有工作区，必须在业务任务或工作区最终关闭时调用 `studio.dispose()`。该方法可重复调用，会释放 facade 及其创建的运行时，并联动卸载已挂载的设计器视图。`studio.unmount()` 只移除视图、保留工作区，适合路由切换后重新挂载。销毁后不再使用 facade 和句柄。

在 Vue 的 `setup` 中直接调用工厂也不会自动清理。如果实例仅属于当前页面，可显式安排：

```ts
import { onScopeDispose } from 'vue'
import { createPrintStudio } from 'print-studio'

const studio = createPrintStudio({ storage: false })
onScopeDispose(studio.dispose)
```

更常见的 Vue 页面写法见 [usePrintStudio](./use-print-studio)。如需跨路由保留实例，在业务模块中创建并持有它，只在工作区最终关闭时销毁；`PrintDesigner` 卸载不会销毁外部传入的 `studio`。一个实例同时只挂载一个设计器。

浏览器打印调用返回不代表打印交互已经结束，应保留实例到打印交互结束或宿主页面退出；不要直接套用纯导出任务的 `finally`。预览句柄、事件监听等清理见[生命周期](./errors#清理资源)。
