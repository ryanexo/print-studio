# PrintDesigner 组件

`PrintDesigner` 是连接工作区的 Vue 可视化设计器组件，从 `print-studio/vue` 导入。接入方式与界面配置见[挂载设计器](./integration-mount)；非 Vue 宿主使用 [mountPrintDesigner()](./mount-print-designer)。

```ts
import { PrintDesigner, usePrintStudio } from 'print-studio/vue'
```

## 用法

```vue
<script setup lang="ts">
import { PrintDesigner, usePrintStudio } from 'print-studio/vue'
import 'print-studio/style.css'

const studio = usePrintStudio({ storage: false })
</script>

<template>
  <PrintDesigner :studio="studio" />
</template>
```

宿主容器必须有明确高度；样式导入一次。推荐显式传入 `studio`，业务按钮与设计器即可共用一份文档，不必通过 `ready` 事件获取上下文。

## Props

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

Props 更新规则：

- `studio` / `context` 在组件创建时选择，不支持热切换；切换时用 `key` 重建组件。
- `plugins/presets/settings/zIndex` 在初始化时应用；`ui` 控制界面区域。
- 传入已有工作区后，`onSave/storage/rendering/elements/parsers` 应在工作区创建处配置，组件上的同名配置被忽略。
- `initialDocument` 有独立 watcher：即使传入 `studio`，后续更新该 prop 也会加载文档。为避免两处驱动文档，推荐统一使用 `studio.document.load/loadJson`。
- `presets.dataSources/pageTemplates` 提供可选预设命令；组件自行创建初始文档时还会使用预设数据源，不会替外部工作区重新初始化文档。

## 事件

| 事件 | 参数与时机 |
| --- | --- |
| `ready` | `EditorContext`；界面及内置能力初始化完成后 |
| `dirty-change` | `boolean`；文档 dirty 状态发生变化时（不立即回放当前值） |
| `error` | `unknown`；命令、启动、组件树及组件公开保存方法等路径捕获的错误 |
| `dispose` | 无参数；视图清理时，包括组件卸载或关联工作区 / 上下文销毁 |

`error` 不是全部业务异步失败的订阅入口；统一错误展示通过 `studio.errors` 接入，facade 调用的失败由调用方处理，见[错误与告警](./errors)。

## ref 暴露

| 成员 | 签名与作用 |
| --- | --- |
| `context` | 组件使用的 `EditorContext` |
| `getDocument()` | `(): PrintDocument`；读取当前文档快照 |
| `loadDocument(document)` | `(document: PrintDocument): void`；加载文档 |
| `save()` | `(): Promise<void>`；触发保存 |
| `isDirty()` | `(): boolean`；查询未保存状态 |

已有 `studio` 时优先使用工作区 API，ref 方法用于不便注入工作区的封装场景。

## 上下文选择与清理

组件优先使用 `studio` 关联的上下文，其次使用 `context`，两者都未提供时才创建自己的上下文（此时 `storage` 默认 `false`）。外部传入 `studio/context` 时，组件卸载不销毁外部运行时，由创建方安排清理；组件自行创建时，卸载会销毁它。上下文复用与作用域清理的完整规则见[设计器状态与上下文](./designer-state)。
