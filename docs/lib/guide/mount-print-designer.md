# mountPrintDesigner() 与 studio.mount()

<script setup>
import ExampleFrame from '../.vitepress/components/example-frame.vue'
</script>

把可视化设计器接入非 Vue 宿主。推荐使用工作区实例上的统一挂载方法 `studio.mount({ el })`；`mountPrintDesigner()` 是同一挂载能力的低阶入口，用于同步句柄与精细生命周期控制。接入选型见[挂载设计器](./integration-mount)。

演练场可体验 `openDesigner(container)` 的挂载与卸载：

<ExampleFrame example="mount" title="studio.mount() 演示" />

```ts
import { mountPrintDesigner } from 'print-studio/designer'
import type {
  DesignerOptions,
  MountedPrintDesigner,
  MountPrintDesignerOptions,
  StudioMountOptions,
} from 'print-studio/designer'
```

## studio.mount({ el })

`createPrintStudio()` / `usePrintStudio()` 返回的工作区实例自带挂载能力，与 Vue `createApp().mount()` 同构：

```ts
const ps = createPrintStudio({ storage: false })
await ps.mount({ el: '#designer' })
ps.unmount() // 卸载视图，工作区保留
ps.dispose() // 销毁工作区并联动清理视图
```

签名与行为：

```ts
function mount(options: StudioMountOptions): Promise<void>
function unmount(): void
```

- `mount()` 返回 `Promise<void>`，界面与内置、传入插件初始化完成后 resolve；启动失败、工作区已销毁或就绪前卸载时 reject。
- 就绪前无需等待即可调用文档与页面 API；`await ps.mount()` 只是确认界面可用。
- `unmount()` 可重复调用，只移除设计器视图；`dispose()` 会联动触发已挂载视图的清理。
- 挂载实现按需加载，纯输出用法（仅 `toPDF` / `toHTML` 等）不会加载设计器视图运行时。

## StudioMountOptions

继承[界面选项 `DesignerOptions`](#designeroptions)，工作区创建选项（`initialDocument`、`storage`、`onSave` 等）在 `createPrintStudio()` 创建时配置：

| 选项 | 说明 |
| --- | --- |
| `el` | 挂载容器元素或 CSS 选择器；容器需要有明确高度，选择器未命中时 reject |
| `onDirtyChange(dirty)` | 文档未保存状态变化回调，对应组件的 `dirty-change`，不立即回放 |
| `onError(error)` | 经 `studio.errors.subscribe` 转发的错误回调（source `designer.mount`），覆盖范围大于组件 `error` 事件，卸载时自动解绑 |

## 最小示例

<<< ../examples/mount-designer.ts

宿主创建一个有明确高度的容器（例如 `<div id="designer" style="height: 100vh"></div>`），`openDesigner(container)` 内部完成实例创建、挂载与状态订阅。页面退出时调用返回的 `close()` 卸载界面。

## 低阶签名

```ts
function mountPrintDesigner(
  container: HTMLElement,
  options?: MountPrintDesignerOptions,
): MountedPrintDesigner
```

返回值 `MountedPrintDesigner`：

| 成员 | 说明 |
| --- | --- |
| `studio` | `DesignStudio`；挂载完成前即可使用其业务 API |
| `ready` | `Promise<void>`；界面及内置、传入插件初始化完成后 resolve；启动失败或初始化完成前卸载时 reject（提前卸载为 `AbortError`） |
| `unmount()` | 移除设计器，可重复调用；未传 `studio` 时同时释放其创建的工作区 |

启动失败时应 `unmount()` 清理挂载句柄；挂载参数校验和工厂创建失败可能直接同步抛出。

与 `studio.mount()` 的差异：

- 同步返回句柄，`ready` 由调用方自行等待与编排；`studio.mount()` 用一个 Promise 表达同一时序。
- `MountPrintDesignerOptions` 额外接受 `studio`（复用已有工作区）与 `PrintStudioOptions`（未传 `studio` 时自建工作区）；`studio.mount()` 挂载的永远是所属工作区。
- 一个容器或一个工作区同时只能挂载一个设计器，两个入口重复挂载都会抛错，且互为可见。

## DesignerOptions

| 选项 | 说明 |
| --- | --- |
| `plugins` | `DesignerPlugin[]`；设计器初始化时安装 |
| `presets` | `DesignerPresets`；`dataSources` / `pageTemplates` 预设 |
| `settings` | 部分 `DesignerSettings`，如 `previewWithData`、`showMargins` |
| `ui` | `menuBar/toolBar/optionsBar/panels/infoBar` 区域开关，默认全部 `true` |
| `zIndex` | 设计器浮层层级 |

`DesignerOptions`、`MountPrintDesignerOptions`、`StudioMountOptions`、`MountedPrintDesigner`、`DesignerPlugin` 和 `DesignerPresets` 从 `print-studio/designer` 导入；`StudioMountOptions` 也可从根入口 `print-studio` 导入。`print-studio/vue` 也导出共享的 `DesignerOptions` 与组件侧 `PrintDesignerProps`。

## 所有权与清理

- `studio.mount()`：视图归工作区所有，`unmount()` 只卸载视图，`dispose()` 释放工作区并联动卸载。
- `mountPrintDesigner()` 未传 `studio`：挂载函数创建并持有工作区，`unmount()` 同时释放它。
- `mountPrintDesigner()` 传入 `studio`：卸载后文档与历史保留，最终由持有方调用 `studio.dispose()`；外部工作区或其上下文销毁时，已挂载视图也会清理。
- 卸载只移除设计器在容器内的专属子节点，保留宿主原有内容；视图监听、拖拽作用域与本次挂载安装的插件一并清理。
