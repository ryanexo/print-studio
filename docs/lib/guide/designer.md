# Vue 设计器：界面与代码共用 facade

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

`usePrintStudio(options)` 依次选择显式 `options.context`、组件树注入的编辑器上下文；都不存在时调用 `createPrintStudio(options)`。复用上下文时只包装已有状态，不重新创建运行时，也不接管上下文的销毁。

| 获取方式 | `studio.dispose()` 的清理范围 |
| --- | --- |
| `createPrintStudio(options)` | facade 及其创建的编辑运行时 |
| `usePrintStudio(options)`，无可复用上下文 | facade 及其创建的编辑运行时 |
| `usePrintStudio({ context })` 或复用注入上下文 | 仅当前 facade；上下文由原持有方释放 |

复用上下文时，`initialDocument/onSave/storage/rendering/elements/parsers` 等运行时选项不会重新应用，应在创建上下文时配置；`defaultElementType` 仍可配置当前 facade。`usePrintStudio` 仅在存在当前 Vue 作用域时注册自动清理，在作用域外调用仍需手动 `dispose()`。直接在 `setup` 中调用 `createPrintStudio()` 也需要持有方安排清理。

### Demo：显式复用外部上下文

<<< ../examples/context.ts

`createSharedWorkspace()` 在业务模块中创建工作区，再把返回的 `studio` 传给 `PrintDesigner`。工作区最终关闭时调用返回的 `dispose()`，先释放 facade，再释放外部上下文。复用组件树注入上下文时遵循相同所有权规则。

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
