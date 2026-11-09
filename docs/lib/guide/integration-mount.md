<script setup>
import ExampleFrame from '../.vitepress/components/example-frame.vue'
</script>

# 挂载设计器

工作区就绪后，把可视化设计器接入页面。两种方式二选一：Vue 项目用 `PrintDesigner` 组件；其他宿主用统一的实例方法 `studio.mount({ el })`。组件 Props、事件与 ref 的完整清单见 [PrintDesigner 组件](./print-designer)；挂载方法与低阶 API 见 [mountPrintDesigner()](./mount-print-designer)。

<ExampleFrame example="mount" title="命令式挂载演示" />

样式无需手动导入：设计器界面渲染在库自管的隔离 iframe 中，样式随界面内联加载，不会污染宿主页面。历史版本要求的 `print-studio/style.css` 导入已不再需要，导出仍保留以兼容旧接入。

## 方式一：Vue 组件

```vue
<script setup lang="ts">
import { PrintDesigner, usePrintStudio } from 'print-studio/vue'

const studio = usePrintStudio({ storage: false })
</script>

<template>
  <PrintDesigner :studio="studio" />
</template>
```

两点要求：

1. **设计器必须有明确高度**。组件根元素是 `height: 100%`，宿主容器（如 `main`）要给出实际高度，常见写法 `height: 100vh` 或 grid 的 `minmax(0, 1fr)`。
2. **显式传入 `studio`**。按钮和设计器共用同一份文档，不需要等待界面 ready 才调用文档 API。

带业务按钮、保存与预览的完整 Vue 页面示例：

<<< ../examples/designer.vue

将文件作为 Vue 页面使用。通过 `usePrintStudio` 获取 facade，再传给 `<PrintDesigner :studio="studio" />`。按钮和界面编辑同一份文档；在组件作用域内获取的 facade 随作用域销毁。示例的网络保存地址需替换；`dirty-change` 可更新「未保存」状态。

## 方式二：实例挂载（非 Vue 宿主）

与 Vue 的 `createApp().mount()` 同构：`createPrintStudio()` 创建实例，`mount()` 挂载界面，`unmount()` 卸载界面，`dispose()` 销毁实例：

```ts
import { createPrintStudio } from 'print-studio'

const ps = createPrintStudio({ storage: false })

await ps.mount({
  el: '#designer', // 容器选择器或 HTMLElement；容器需要有明确高度
  onDirtyChange(dirty) {
    console.log('未保存：', dirty)
  },
  onError(error) {
    console.error('设计器错误', error)
  },
})

ps.document.rename('订单模板') // 界面就绪后，代码与界面操作同一份文档

// 页面退出时：卸载界面（工作区保留，可再次 mount）
ps.unmount()

// 工作区最终关闭时：释放全部资源
ps.dispose()
```

挂载行为要点：

- `mount()` 返回 `Promise<void>`，界面与插件初始化完成后 resolve；启动失败或就绪前卸载时 reject，调用方在失败后应 `dispose()`（自建工作区）或 `unmount()` 清理。
- `el` 接受 CSS 选择器或 `HTMLElement`；选择器未命中时 reject。设计器在容器内的专属子节点中渲染，卸载只移除该子节点。
- 一个工作区同时只能挂载一个设计器，重复挂载 reject。挂载前调用 `unmount()`（如前端框架的 effect 立即清理）会取消本次挂载并以 `AbortError` reject。
- `mount` 选项见 [StudioMountOptions](./mount-print-designer#studiomountoptions)。

## 低阶 API：mountPrintDesigner()

`studio.mount()` 覆盖绝大多数场景。需要同步拿到挂载句柄、把已有工作区挂到多个容器之一轮换、或自己编排 `ready` 时序时，使用 `print-studio/designer` 的 `mountPrintDesigner()`，详见 [mountPrintDesigner()](./mount-print-designer)：

```ts
import { mountPrintDesigner } from 'print-studio/designer'

const mounted = mountPrintDesigner(container, { studio: ps })
await mounted.ready
```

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

`unmount()` 只移除设计器视图，工作区与文档保留，可以再次 `mount()`；`dispose()` 释放工作区并联动清理已挂载视图，两者分工与 Vue 的 `unmount()` / 应用销毁一致。

- `mountPrintDesigner()` 未传 `studio` 时自行创建并持有工作区，`unmount()` 同时释放它；传入已有 `studio` 时卸载只清理视图，运行时归持有方所有。
- 卸载会清理视图监听、拖拽作用域及本次挂载安装的插件；预先安装的插件保持原有所有权。
- 不要复用已销毁的实例，也不要把同一实例同时挂载到多个设计器。

## 预期结果

- 挂载完成后画布出现默认文档（或已加载的模板），可选中、编辑、撤销。
- 修改文档后 `dirty-change` / `onDirtyChange` 收到 `true`；保存成功后收到 `false`。
- 路由离开或调用 `unmount()` 后，容器恢复原状，`localStorage` 草稿按配置保留；`dispose()` 后草稿按存储配置保留，工作区不可再用。

设计器挂好、模板保存后，进入[预览与打印](./integration-print)。
