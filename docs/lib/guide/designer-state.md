# 设计器状态与上下文

<script setup>
import ExampleFrame from '../.vitepress/components/example-frame.vue'
</script>

本页讲两类集成需求：业务代码如何**响应**设计器状态（选中、脏标记、撤销栈），以及如何在多个组件或路由间**共享**同一个编辑上下文。挂载方式本身见[挂载设计器](./integration-mount)。

## 在 Vue 中响应状态

`studio` 的查询属性是响应式的，直接放进 `computed` 即可：

```ts
import { computed } from 'vue'

const pageCount = computed(() => studio.page.list.length)
const canUndo = computed(() => studio.history.canUndo)
const dirty = computed(() => studio.document.dirty)
```

状态需要实时更新时使用 getter、`computed` 或事件；避免把 `const dirty = studio.document.dirty` 当作持续更新的订阅。文档内容变化订阅使用 `document:changed` 事件，见[事件](./extensions)。右侧状态面板在操作设计器时实时刷新：

<ExampleFrame example="state" title="设计器状态实时面板" />

## 快照与订阅（非 Vue 宿主）

不依赖 Vue 响应式时，使用不可变快照加订阅：

```ts
function renderState() {
  const state = studio.state.getSnapshot()
  console.log(state.dirty, state.selectionIds)
}
renderState()
const offState = studio.state.subscribe(renderState)
offState()
```

快照类型 `StudioSnapshot` 从 `print-studio` 导入：

| 字段 | 类型 |
| --- | --- |
| `activePageId` | `string \| undefined` |
| `dirty` | `boolean` |
| `canUndo` / `canRedo` | `boolean` |
| `selectionIds` | `readonly string[]` |

订阅行为要点：

- 快照及 ID 数组被冻结，只读使用；依赖状态未变化时重复读取返回同一对象。
- 订阅不立即回放当前值，注册后需自行读取一次。
- 字段变化时同步通知；一次业务操作可能触发多次回调，回调无参数，抛错会进入 `studio.errors`。
- 这不是完整文档订阅：文本内容变化但以上字段未变时不触发；完整变化用 `document:changed`。
- 保存导致 dirty 改变同样会通知。主动调用解绑函数；`studio.dispose()` 也会清理该 facade 创建的订阅。

快照数据只读使用，更新仍通过 facade 方法提交。

## 上下文复用

`usePrintStudio` 的上下文选择顺序：

1. 显式传入 `options.context`；
2. 祖先组件通过 Vue inject 提供的上下文；
3. 都没有时新建独立运行时。

需要跨组件共享时，用 `createEditorContext` 显式创建（从 `print-studio/vue` 导入）：

<<< ../examples/context.ts

`createSharedWorkspace()` 返回的 `studio` 可传给当前页面的 `<PrintDesigner :studio>`，也可在兄弟组件中再次以 `{ context }` 调用 `usePrintStudio`；宿主关闭时调用 `dispose()` 一次性释放 facade 与上下文。

复用规则：

- 复用已有上下文时，`usePrintStudio` 只应用 `defaultElementType`；其余初始化选项（`onSave/storage/rendering` 等）在上下文创建处配置才有效。
- 注入只能从祖先流向后代：父页面拿不到子设计器的注入，`usePrintStudio` 也不会把上下文提供给兄弟组件；跨组件共享必须显式传递 `studio` 或 `context`。
- 仅在本次调用创建运行时时，作用域销毁才释放运行时；复用时由上下文创建方负责。

## 资源所有权

| 场景 | 卸载时的行为 |
| --- | --- |
| `usePrintStudio` 新建的运行时 | 随当前 Vue 作用域销毁 |
| `usePrintStudio({ context })` 复用 | 只释放本次 facade，不动共享上下文 |
| `createPrintStudio` 工厂 | 由调用方显式 `dispose()` |
| `PrintDesigner` 自建上下文 | 组件卸载时销毁 |
| `PrintDesigner` 收到外部 `studio/context` | 只清理视图，运行时归创建方 |

详细所有权威容见 [PrintDesigner 组件](./print-designer#上下文选择与清理)与 [mountPrintDesigner()](./mount-print-designer#所有权与清理)。
