# mountPrintDesigner()

`mountPrintDesigner` 用于在非 Vue 模板环境（或需要完全手动控制生命周期的场景）把设计器挂载到 HTML 容器，从 `print-studio/designer` 导入。接入选型见[挂载设计器](./integration-mount)。

```ts
import { mountPrintDesigner } from 'print-studio/designer'
import type {
  DesignerOptions,
  MountPrintDesignerOptions,
  MountedPrintDesigner,
} from 'print-studio/designer'
```

## 签名

```ts
function mountPrintDesigner(
  container: HTMLElement,
  options?: MountPrintDesignerOptions,
): MountedPrintDesigner
```

## 最小示例

<<< ../examples/mount-designer.ts

宿主创建一个有明确高度的容器（例如 `<div id="designer" style="height: 100vh"></div>`），取得其 `HTMLElement` 后调用 `openDesigner(container)`。返回的 `studio` 用于业务操作，页面退出时调用返回的 `close()`。样式在宿主导入一次。

## 返回值 `MountedPrintDesigner`

| 成员 | 说明 |
| --- | --- |
| `studio` | `DesignStudio`；挂载完成前即可使用其业务 API |
| `ready` | `Promise<void>`；界面及内置、传入插件初始化完成后 resolve；启动失败或初始化完成前卸载时 reject（提前卸载为 `AbortError`） |
| `unmount()` | 移除设计器，可重复调用；未传 `studio` 时同时释放其创建的工作区 |

启动失败时应 `unmount()` 清理挂载句柄；挂载参数校验和工厂创建失败可能直接同步抛出。`ready` 无需等待即可调用文档与页面 API。

## 选项 `MountPrintDesignerOptions`

继承[界面选项 `DesignerOptions`](#designeroptions)与[工作区创建选项 `PrintStudioOptions`](./create-print-studio#选项)，并增加：

| 选项 | 说明 |
| --- | --- |
| `studio` | 传入已有工作区（外部管理生命周期）；传入后只使用界面选项与回调，创建选项应在工作区创建处配置 |
| `onDirtyChange(dirty)` | 文档未保存状态变化回调，对应组件的 `dirty-change`，不立即回放 |
| `onError(error)` | 经 `studio.errors.subscribe` 转发的错误回调（source `designer.mount`），覆盖范围大于组件 `error` 事件，卸载时自动解绑 |

内部创建工作区时，默认文档工厂使用 `presets.dataSources`；显式 `createDocument` 可替换该工厂。一个容器或一个工作区同时只能挂载一个设计器，重复挂载同步抛错。

## `DesignerOptions`

| 选项 | 说明 |
| --- | --- |
| `plugins` | `DesignerPlugin[]`；设计器初始化时安装 |
| `presets` | `DesignerPresets`；`dataSources` / `pageTemplates` 预设 |
| `settings` | 部分 `DesignerSettings`，如 `previewWithData`、`showMargins` |
| `ui` | `menuBar/toolBar/optionsBar/panels/infoBar` 区域开关，默认全部 `true` |
| `zIndex` | 设计器浮层层级 |

`DesignerOptions`、`MountPrintDesignerOptions`、`MountedPrintDesigner`、`DesignerPlugin` 和 `DesignerPresets` 从 `print-studio/designer` 导入；`print-studio/vue` 也导出共享的 `DesignerOptions` 与组件侧 `PrintDesignerProps`。

## 所有权与清理

- 未传 `studio`：挂载函数创建并持有工作区，`unmount()` 同时释放它。
- 传入 `studio`：卸载后文档与历史保留，最终由持有方调用 `studio.dispose()`；外部工作区或其上下文销毁时，已挂载视图也会清理。
- 卸载只移除设计器在容器内的专属子节点，保留宿主原有内容；视图监听、拖拽作用域与本次挂载安装的插件一并清理。
- studio 自身 `dispose()` 会联动触发已挂载视图的清理。
