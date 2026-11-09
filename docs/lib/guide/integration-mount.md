<script setup>
import ExampleFrame from '../.vitepress/components/example-frame.vue'
</script>

# 挂载设计器

工作区就绪后，把可视化设计器接入页面。两种方式二选一：Vue 项目用 `PrintDesigner` 组件；其他宿主（或需要完全手动控制时）用 `mountPrintDesigner()`。组件 Props、事件与 ref 的完整清单见 [PrintDesigner 组件](./print-designer)与 [mountPrintDesigner()](./mount-print-designer)。

<ExampleFrame example="mount" title="命令式挂载演示" />

## 方式一：Vue 组件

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

三点要求：

1. **设计器必须有明确高度**。组件根元素是 `height: 100%`，宿主容器（如 `main`）要给出实际高度，常见写法 `height: 100vh` 或 grid 的 `minmax(0, 1fr)`。
2. **样式导入一次**。`import 'print-studio/style.css'` 放在宿主入口或该页面，重复导入无害但无必要。
3. **显式传入 `studio`**。按钮和设计器共用同一份文档，不需要等待界面 ready 才调用文档 API。

带业务按钮、保存与预览的完整 Vue 页面示例：

<<< ../examples/designer.vue

将文件作为 Vue 页面使用。通过 `usePrintStudio` 获取 facade，再传给 `<PrintDesigner :studio="studio" />`。按钮和界面编辑同一份文档；在组件作用域内获取的 facade 随作用域销毁。示例的网络保存地址需替换；`dirty-change` 可更新「未保存」状态。

## 方式二：命令式挂载

非 Vue 宿主从 `print-studio/designer` 导入：

```ts
import { mountPrintDesigner } from 'print-studio/designer'
import 'print-studio/style.css'

const container = document.querySelector<HTMLElement>('#designer')
if (!container) {
  throw new Error('设计器容器不存在')
}

const mounted = mountPrintDesigner(container, {
  storage: false,
  onDirtyChange(dirty) {
    console.log('未保存：', dirty)
  },
  onError(error) {
    console.error('设计器错误', error)
  },
})

await mounted.ready // 界面与插件初始化完成后 resolve
mounted.studio.document.rename('订单模板')

// 页面退出时
mounted.unmount()
```

挂载行为要点：

- `mountPrintDesigner` 同步返回 `MountedPrintDesigner`（`studio` / `ready` / `unmount()`）；`ready` 失败时 reject，调用方应 `unmount()` 清理。
- 只接受浏览器中的 `HTMLElement`；设计器在容器内的专属子节点中渲染，卸载只移除该子节点。
- 未传 `studio` 时挂载函数创建并持有工作区，`unmount()` 同时释放它；传入已有 `studio` 时卸载后文档保留，由持有方负责 `dispose()`。
- 一个容器、一个工作区同时只能挂载一个设计器，重复挂载同步抛错。

## 界面配置

`ui`、`settings`、`zIndex`、`presets` 在初始化时应用（组件与命令式挂载同义）：

```vue
<PrintDesigner
  :studio="studio"
  :ui="{ menuBar: false, toolBar: true, optionsBar: true, panels: true, infoBar: true }"
  :settings="{ previewWithData: true, showMargins: true }"
  :z-index="3000"
  :presets="{ dataSources: [orderSource] }"
/>
```

| 选项 | 作用 |
| --- | --- |
| `ui` | 五个界面区域开关：`menuBar`（菜单栏）、`toolBar`（工具栏）、`optionsBar`（工具选项栏）、`panels`（属性面板）、`infoBar`（信息栏），默认全部 `true` |
| `settings` | 设计时行为，如 `previewWithData`（画布使用数据源示例数据渲染）、`showMargins`（显示页边距） |
| `zIndex` | 设计器浮层层级，浮层默认值不满足宿主叠层时配置 |
| `presets` | `dataSources` / `pageTemplates` 预设，注册为菜单中的快捷命令；组件自建文档时还会使用预设数据源 |

`settings.previewWithData` 只影响设计画布的展示；预览和打印的真实数据仍由 `preview(input)` / `print(input)` 注入。

## 状态回调

| Vue 事件 | 命令式回调 | 触发时机 |
| --- | --- | --- |
| `ready(context)` | `ready` Promise | 界面与内置能力初始化完成 |
| `dirty-change(dirty)` | `onDirtyChange(dirty)` | 文档未保存状态变化 |
| `error(error)` | `onError(error)` | 错误经 `studio.errors` 上报时 |
| `dispose()` | ——（随 `unmount` 结束） | 视图清理 |

`onError` 通过订阅 `studio.errors` 实现，覆盖范围大于组件 `error` 事件；它不替代业务调用自身的失败处理。业务按钮直接调用 `studio` API，失败由调用方按[错误与告警](./errors)处理。

## 卸载与资源所有权

- 组件或挂载函数**自行创建**的上下文，随卸载销毁；外部传入 `studio` / `context` 时卸载只清理视图，运行时归创建方所有。
- 卸载会清理视图监听、拖拽作用域及本次挂载安装的插件；预先安装的插件保持原有所有权。
- 外部工作区保留后可以重新挂载；不要复用已销毁的实例，也不要把同一实例同时挂载到多个设计器。

## 预期结果

- 挂载完成后画布出现默认文档（或已加载的模板），可选中、编辑、撤销。
- 修改文档后 `dirty-change` / `onDirtyChange` 收到 `true`；保存成功后收到 `false`。
- 路由离开或调用 `unmount()` 后，容器恢复原状，`localStorage` 草稿按配置保留。

设计器挂好、模板保存后，进入[预览与打印](./integration-print)。
