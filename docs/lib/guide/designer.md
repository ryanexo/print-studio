# Vue 设计器

## 最小接入

```vue
<script setup lang="ts">
import { ref } from 'vue'
import type { PrintDocument } from 'print-studio'
import { PrintDesigner } from 'print-studio/vue'
import 'print-studio/style.css'

const designer = ref<InstanceType<typeof PrintDesigner>>()
const dirty = ref(false)

async function saveDocument(document: PrintDocument): Promise<void> {
  const response = await fetch('/api/print-template', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(document),
  })
  if (!response.ok) {
    throw new Error('保存模板失败')
  }
}

function handleError(error: unknown): void {
  console.error(error)
}
</script>

<template>
  <div style="height: 80vh">
    <PrintDesigner
      ref="designer"
      :on-save="saveDocument"
      @dirty-change="dirty = $event"
      @error="handleError"
    />
  </div>
</template>
```

`/api/print-template` 为示意业务接口，由宿主实现。组件不内置后端服务。宿主必须为设计器提供高度；组件创建私有 Pinia 和上下文，无需额外安装设计器 Pinia。每个组件实例的文档、历史、命令与注册表独立，卸载时自动释放上下文资源。

## Props

| 属性 | 类型 | 默认行为 |
| --- | --- | --- |
| `initialDocument` | `PrintDocument` | 不传时创建空白文档；后续替换该 prop 会加载新文档 |
| `onSave` | `(document: PrintDocument) => Promise<void>` | 业务保存回调，成功后更新保存基线 |
| `elements` | `ElementDefinition[]` | 追加或覆盖实例元素定义 |
| `parsers` | `DocumentParser<unknown, unknown>[]` | 追加或覆盖实例解析器 |
| `plugins` | `DesignerPlugin[]` | 启动时安装，卸载时清理 |
| `presets` | `DesignerPresets` | 提供数据源与页面模板预设 |
| `rendering` | `{ worker?: boolean; workerTimeoutMs?: number }` | `worker: false`，超时 `60000` ms |
| `settings` | 设计器视图设置的部分字段 | 在初始化时应用，见下表 |
| `storage` | `DocumentStorage \| false` | 默认 `false`，关闭文档自动持久化 |
| `ui` | `{ menuBar?, toolBar?, optionsBar?, panels?, infoBar? }`，各项为 `boolean` | 各区域默认显示 |
| `zIndex` | `number` | 配置实例浮层层级起点 |

除 `initialDocument` 外，上述配置按创建或初始化阶段读取，不提供统一的 prop 热更新保证。运行中改变设置应通过 `ready` 获取上下文，再调用对应 action。

### settings

| 字段 | 类型 | 默认值 |
| --- | --- | --- |
| `gridSize` | `number`，mm | `5` |
| `showGrid` | `boolean` | `false` |
| `showGuides` / `showMargins` / `showRulers` | `boolean` | `true` |
| `snapToElements` / `snapToGuides` / `snapToMargins` | `boolean` | `true` |
| `snapToGrid` / `guidesLocked` / `previewWithData` | `boolean` | `false` |
| `pageLayoutMode` | `'grid' \| 'horizontal' \| 'vertical'` | `'vertical'` |

具体字段签名也可从 `PrintDesigner` 的[生成参考](../api/)查看。设计器设置类型并未作为独立名称从包入口导出。

### 预设与自动存储

`DesignerPresets` 包含 `dataSources?: DataSource[]`、`pageTemplates?: PageTemplate[]`。无初始文档时，数据源预设成为初始数据源；已有文档不会被覆盖。预设也会生成菜单命令，供用户添加数据源或应用页面模板。

```ts
import type { DocumentStorage } from 'print-studio/vue'

const storage: DocumentStorage = {
  get() {
    return localStorage.getItem('my-business:print-template')
  },
  set(json) {
    localStorage.setItem('my-business:print-template', json)
  },
}
```

`DocumentStorage` 是同步适配器，存取序列化 JSON。自动存储不表示业务保存完成，也不会清除业务脏状态。多实例应使用不同存储键。

## 事件

| 事件 | 参数 | 时机 |
| --- | --- | --- |
| `ready` | `EditorContext` | 设计器初始化并完成启动显示后 |
| `dirty-change` | `boolean` | 文档与保存基线的差异状态变化时 |
| `error` | `unknown` | 启动失败、组件树错误、命令失败或暴露的 `save()` 失败时 |

`error` 事件用于宿主观察上述失败，并非所有 `ctx.errors.capture()` 的通用事件流。修改初始文档会加载文档并重置历史与保存基线；不要用深度双向监听把每次编辑重新加载回组件。

## 暴露的方法

通过组件 ref 使用：

| 成员 | 签名与说明 |
| --- | --- |
| `context` | `EditorContext`，实例上下文 |
| `getDocument()` | 返回当前文档快照 |
| `loadDocument(document)` | 加载并归一化文档，重置历史及保存基线 |
| `save()` | `Promise<void>`，执行配置的业务保存；失败捕获后继续拒绝 |
| `isDirty()` | `boolean`，是否存在未保存变更 |

保存期间继续编辑时，成功基线只更新到已保存快照，后续变更仍为脏状态。未配置 `onSave` 时调用暴露的 `save()` 会失败；应先提供业务保存回调。

## 独立创建 EditorContext

```ts
import { createEditorContext } from 'print-studio/vue'

const ctx = createEditorContext({
  storage: false,
  persistPreferences: false,
})

ctx.store().view.updateSettings({ showGrid: true })
await ctx.commands.execute('edit.undo')
const snapshot = ctx.store().document.getDocument()
console.log(snapshot)
ctx.dispose?.()
```

工厂创建私有 store，安装内置插件，但不挂载设计器界面。选项包含 `initialDocument`、`createDocument`、`onSave`、`storage`、`errors`、`persistPreferences`、`elements`、`parsers` 和 `rendering`，完整签名见 API 参考。默认关闭文档存储与界面偏好持久化。

`ctx.store()` 是聚合状态入口；修改使用 `ctx.store().element.update(...)`、`ctx.store().history.undo()` 等命名空间 action。读取选中元素使用 `ctx.getSelection()`。通过组件 `ready` 得到的上下文随组件卸载销毁；自行创建的上下文由调用方释放。

## 用组件上下文执行设计操作

```ts
import type { EditorContext } from 'print-studio/vue'

function handleReady(ctx: EditorContext): void {
  const store = ctx.store()
  const node = store.element.add(
    'text',
    {
      x: 10,
      y: 10,
      width: 100,
      height: 12,
    },
    store.page.activeId,
  )
  if (node) {
    store.element.updateProps(node.id, { text: '通过 API 创建的标题' })
  }
}
```

通过 `<PrintDesigner @ready="handleReady" />` 绑定上面的函数。后续业务按钮应持有此上下文并调用相同的 action；需要在组件卸载时清理业务监听。页面配置、元素修改、组合布局、JSON 导入导出及所有参数和返回值见[设计操作 API](./design-api)、[内置元素](./elements)及[布局 API](./layout)。
