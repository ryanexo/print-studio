# 初始化工作区

<script setup>
import ExampleFrame from '../.vitepress/components/example-frame.vue'
</script>

一切编辑与输出的起点是工作区（`DesignStudio`）。本页讲如何创建它、每个初始化选项的作用，以及保存与草稿策略的配置方式。API 签名细节见 [createPrintStudio()](./create-print-studio) 与 [usePrintStudio()](./use-print-studio)。

演练场中的「设计器首例」配置了 `onSave` 与手动保存/恢复，可对照体验本页的保存策略：

<ExampleFrame example="workspace" title="初始化与保存演示" />

## 选择创建方式

| 场景 | 使用 | 导入 |
| --- | --- | --- |
| Vue 页面组件中创建，随组件作用域自动释放 | `usePrintStudio(options)` | `print-studio/vue` |
| 业务模块持有工作区、跨路由保留、纯代码操作 | `createPrintStudio(options)` | `print-studio` |
| 多个组件共享同一上下文 | `usePrintStudio({ context })`，见[设计器状态与上下文](./designer-state) | `print-studio/vue` |

两者返回完全相同的 `DesignStudio`，业务代码不感知差别：

```ts
// Vue 组件内
import { usePrintStudio } from 'print-studio/vue'
const studio = usePrintStudio({ storage: false })

// 业务模块内
import { createPrintStudio } from 'print-studio'
const studio = createPrintStudio({ storage: false })
```

`usePrintStudio` 在当前 Vue 作用销毁时自动释放本次创建的运行时；`createPrintStudio` 需要在合适的时机显式调用 `studio.dispose()`（组件卸载、路由离开或服务关闭时）。

## 初始化选项

`PrintStudioOptions` 全部字段（均可省略）：

| 选项 | 类型 | 默认 | 作用 |
| --- | --- | --- | --- |
| `initialDocument` | `PrintDocument` | 无 | 首次打开使用的文档；优先级最高 |
| `createDocument` | `() => PrintDocument` | 内置空白文档 | 每次新建文档的工厂，应每次返回新的有效文档 |
| `defaultElementType` | `string` | 无 | 设置默认元素类型（如工具栏默认选中 `text`） |
| `onSave` | `(document: PrintDocument) => Promise<void>` | 无 | `document.save()` 的落盘实现；未配置时不能调用保存 |
| `storage` | `DocumentStorage \| false` | 内置 localStorage 草稿 | 本地草稿读写；`false` 表示关闭自动草稿 |
| `errors` | `ErrorRuntime` | 内置错误运行时 | 接入宿主统一错误展示，见[错误与告警](./errors) |
| `rendering` | `Partial<RuntimeConfig['rendering']>` | 见下 | 输出执行配置：`fonts`、`worker`（默认 `false`）、`workerTimeoutMs`（默认 `60000`） |
| `elements` | `ElementDefinition[]` | 无 | 追加或覆盖自定义元素定义 |
| `parsers` | `DocumentParser[]` | 内置 html / pdf | 追加或按 id 覆盖解析器 |

`DocumentStorage` 是 `{ get(): string | null; set(json: string): void }`——`get` 同步返回草稿 JSON 或 `null`，`set` 同步写入。草稿写入约有 600ms 延迟，用于页面意外关闭后的自动恢复，不能替代服务器保存。

## 初始文档的选择顺序

初始化和加载文档按以下优先级确定首次文档：

1. 传入 `initialDocument` 时直接使用；
2. 否则读取 `storage` 草稿，读到则恢复；
3. 否则调用 `createDocument`（未传时创建内置空白文档，包含一个 A4 页面与空白页面模板）。

`presets.dataSources`（挂载选项）会在组件自行创建文档时注入预设数据源；完整预制模板建议用 `studio.document.load()` 传入，而不是塞进工厂。

## 初始化示例

带保存与草稿的完整初始化：

```ts
import { createPrintStudio } from 'print-studio'

const studio = createPrintStudio({
  storage: {
    get() {
      return localStorage.getItem('tenant-a:receipt')
    },
    set(json) {
      localStorage.setItem('tenant-a:receipt', json)
    },
  },
  async onSave(document) {
    const response = await fetch('/api/print-templates/receipt', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(document),
    })
    if (!response.ok) {
      throw new Error(`保存失败：${response.status}`)
    }
  },
  rendering: {
    fonts: [{ family: 'Receipt', url: '/fonts/receipt-regular.woff2' }],
  },
})
```

保存、加载与清理必须配对：

```ts
await studio.document.save() // 调用 onSave，成功后更新保存基准、清除 dirty
studio.document.loadJson(json) // 加载业务模板，重置历史与保存基准
studio.dispose() // 宿主关闭时释放运行时；dispose 后再调用任何输出会拒绝
```

## 预期结果

- 初始化后 `studio.page.list` 至少有 1 个页面，`studio.document.data` 返回只读快照。
- 修改后 `studio.document.dirty` 变为 `true`；`save()` 成功后回到 `false`。
- `storage: false` 时刷新页面不恢复草稿；配置 storage 后重开会恢复约 600ms 前的内容。
- `onSave` 抛错时保存失败，错误进入 `studio.errors`，`dirty` 保持 `true`。

配置好工作区后，进入[挂载设计器](./integration-mount)。
