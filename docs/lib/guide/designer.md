# Vue 设计器：界面与代码共用 facade

本页讲解 `PrintDesigner` 组件和业务页面集成。首次接入先运行[快速开始](./getting-started)；工作区获取分别查阅 [usePrintStudio](./use-print-studio) 与 [createPrintStudio](./create-print-studio)。

## Demo：业务按钮、保存与预览

<<< ../examples/designer.vue

将文件作为 Vue 页面使用。通过 `usePrintStudio` 获取 facade，再传给 `<PrintDesigner :studio="studio" />`。按钮和界面编辑同一份文档；在组件作用域内获取的 facade 随作用域销毁。无需等待界面 ready 才调用文档或页面 API。

设计器必须有明确高度，样式在宿主入口或该页面导入一次。`dirty-change` 可更新“未保存”状态。示例的网络保存地址需替换。

## Demo：先加载模板再展示设计器

先通过业务接口获得 JSON，然后挂载包含上例逻辑的编辑页；也可在业务加载回调中调用：

```ts
const response = await fetch('/api/print-templates/invoice')
if (!response.ok) {
  throw new Error(`加载失败：${response.status}`)
}
const json = await response.text()
studio.document.loadJson(json)
```

如需在路由之间保留实例，可在业务模块中 `createPrintStudio()`，传给当前页面的 `PrintDesigner`，在业务工作区最终关闭时 `dispose()`。不要复用已经销毁的实例。同一实例不要同时挂载多个编辑器。

## 上下文复用与资源所有权

`PrintDesigner` 优先使用 `studio` 关联的上下文，其次使用 `context`，两者都未提供时才创建自己的上下文。外部传入 `studio/context` 时，组件卸载不销毁外部运行时，由创建方安排清理。组件自行创建时，卸载会销毁它。

`usePrintStudio` 的选择顺序、作用域清理和复用时哪些选项生效，统一见[独立 API 文档](./use-print-studio#上下文选择与选项)。工厂的手动清理见 [createPrintStudio](./create-print-studio)。

推荐明确传入 `studio`，业务按钮和设计器即可共用一份文档，不必通过 `ready` 再获取 facade。

## Demo：裁剪界面、设置设计时数据预览

```vue
<PrintDesigner
  :studio="studio"
  :ui="{
    menuBar: false,
    infoBar: true,
    optionsBar: true,
    panels: true,
    toolBar: true,
  }"
  :settings="{ previewWithData: true, showMargins: true }"
  :z-index="3000"
/>
```

`settings.previewWithData` 在编辑画布使用示例数据，`studio.preview(realInput)` 则查看真实业务数据的打印输出。实例创建配置（例如 `initialDocument/onSave/storage/rendering`）在创建 facade 时传入；已传 `studio` 时，不再在组件上重复声明这些配置。

## 在 Vue 中响应状态

```ts
import { computed } from 'vue'

const pageCount = computed(() => studio.page.list.length)
const canUndo = computed(() => studio.history.canUndo)
const dirty = computed(() => studio.document.dirty)
```

状态需要实时更新时使用 getter、`computed` 或事件，避免把 `const dirty = studio.document.dirty` 当作持续更新的订阅。快照数据只读使用，更新仍通过 facade 方法。

## 组件 Props

| Prop | 类型与作用 |
| --- | --- |
| `studio` | `DesignStudio`；推荐传入的业务工作区 |
| `context` | `EditorContext`；已有上下文的进阶接入；`studio` 优先 |
| `initialDocument` | `PrintDocument`；自行创建上下文时的初始文档，后续 prop 更新会加载文档 |
| `onSave` | `(document: PrintDocument) => Promise<void>`；自行创建上下文时配置保存 |
| `storage` | `DocumentStorage \| false`；自行创建时的草稿策略，默认 `false` |
| `rendering` | 输出执行配置；自行创建上下文时使用 |
| `elements` / `parsers` | 自定义元素 / 解析器数组；自行创建上下文时使用 |
| `plugins` | `DesignerPlugin[]`；设计器初始化时安装 |
| `presets` | `DesignerPresets`；数据源、页面模板预设 |
| `settings` | 部分 `DesignerSettings`；初始化时应用，如数据预览、边距显示 |
| `ui` | 可选 `menuBar/toolBar/optionsBar/panels/infoBar` 布尔值；每项默认 `true` |
| `zIndex` | `number`；初始化时配置设计器浮层层级 |

`studio/context` 在组件创建时选择，不支持更新这两个 prop 来热切换；切换时重建组件。`plugins/presets/settings/zIndex` 在初始化时应用，`ui` 控制界面区域。

传入已有工作区后，`onSave/storage/rendering/elements/parsers` 应在工作区创建处配置。`initialDocument` 有独立 watcher：即使传入 `studio`，后续更新该 prop 也会加载文档。为避免两处驱动文档，推荐统一使用 `studio.document.load/loadJson`。

`presets.dataSources/pageTemplates` 提供可选预设命令；组件自行创建初始文档时还会使用预设数据源，不会替外部工作区重新初始化文档。

## 组件事件与 ref

| 事件 | 参数与时机 |
| --- | --- |
| `ready` | `EditorContext`；界面及内置能力初始化完成后 |
| `dirty-change` | `boolean`；文档 dirty 状态发生变化时 |
| `error` | `unknown`；命令、启动、组件树及组件公开保存方法等路径捕获的错误 |

`error` 不是全部业务异步失败的订阅入口；统一错误展示通过 `studio.errors` 接入。facade 调用仍由调用方处理失败，详见[错误指南](./errors)。

组件 ref 暴露 `context`、`getDocument(): PrintDocument`、`loadDocument(document): void`、`save(): Promise<void>` 和 `isDirty(): boolean`。已有 `studio` 时优先使用工作区 API。
