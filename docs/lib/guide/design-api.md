# 通过 API 编辑设计文档

本章覆盖会改变设计产物的操作。缩放、吸附、参考线、悬停、面板布局等辅助交互不单独展开；选区仅作为对齐、分布和层级操作的必要输入说明。完整工作流见[订单设计示例](./recipe)。

## 两种构建方式与类型入口

- 独立生成文档：用 `print-studio/core` 的工厂构建普通 `PrintDocument`，自由组合页面、元素和布局结构，再交给 `createPrintStudio()` 输出。
- 编辑正在运行的设计器：通过 `ready(ctx)` 或 `createEditorContext()` 获取上下文，调用 `ctx.store()` 的领域 action。不要直接修改查询返回的模型引用，否则会绕过历史、布局联动及动作事件。

```ts
import type { EditorContext } from 'print-studio/vue'

type DesignStore = ReturnType<EditorContext['store']>
type PagePatch = Parameters<DesignStore['page']['update']>[1]
type ElementPatch = Parameters<DesignStore['element']['update']>[1]
type MutationOptions = Parameters<DesignStore['element']['update']>[2]
type TemplatePatch = Parameters<DesignStore['template']['update']>[1]
type RepeatPatch = Parameters<DesignStore['repeatGroup']['update']>[1]
type FollowPatch = Parameters<DesignStore['followBlock']['update']>[1]
```

这些是宿主可声明的类型别名，直接跟随包的公开签名；不是包内独立命名导出。`PrintDocument`、`PageNode`、`PageTemplate`、`ElementNode`、`RepeatGroup`、`FollowBlock`、`LayoutTarget`、`ElementLayoutPatch`、`PageMargins` 从 `print-studio/core` 导入。状态与 computed 在 `store` 上均已解包，不使用 `.value`。

下面签名使用 TypeScript 方法记法，左侧域名表示调用位置，例如 `page.add(...)` 实际为 `ctx.store().page.add(...)`。

## 文档生命周期与 JSON 导入导出

| API 定义 | 行为 |
| --- | --- |
| `document.create(): void` | 调用初始化的文档工厂并清空第一页元素，提交可撤销历史 |
| `document.rename(name: string): void` | 去除首尾空白；空名称忽略 |
| `document.getDocument(): PrintDocument` | 返回深拷贝快照，适合保存、导出和打印 |
| `document.load(value: PrintDocument): void` | 归一化并替换文档，重置历史、编辑会话与保存基线 |
| `document.loadJson(json: string): void` | 解析 JSON 后执行相同加载流程；无效 JSON 抛 `DesignerException` |
| `document.save(): Promise<void>` | 调用初始化的 `onSave(snapshot)`；成功更新保存基线 |

只读状态：`document.data: PrintDocument`、`document.dirty: boolean`、`document.saving: boolean`、`document.hasSaveHandler: boolean`。`save()` 缺少回调会同步抛错，业务失败会拒绝 Promise；直接调用 action 的错误由宿主边界交给 `ctx.errors`，见[异常处理](./errors)。

```ts
import { createEditorContext } from 'print-studio/vue'

const ctx = createEditorContext({
  storage: false,
  async onSave(snapshot) {
    localStorage.setItem('business:template', JSON.stringify(snapshot))
  },
})
const store = ctx.store()
store.document.rename('发货单')
const json: string = JSON.stringify(store.document.getDocument(), null, 2)
store.document.loadJson(json)
await store.document.save()
ctx.dispose?.()
```

上述保存适配器演示本地存储，业务项目可替换为 HTTP 请求。导出 JSON 无需解析器；保存原始设计快照，不保存 HTML 或分页后的结果。先用 `deserializeDocument(raw, ctx.elements)` 可以取得被剔除的 `skippedTypes: string[]`，再决定是否加载。自定义元素必须在加载前注册。

## 页面创建、配置和复制

```ts
type PagePatch = Partial<
  Pick<
    PageNode,
    'background' | 'height' | 'margins' | 'name' | 'templateId' | 'width'
  >
>
```

| API 定义 | 行为 |
| --- | --- |
| `page.add(width: number, height: number, name?: string, overrides?: Omit<PagePatch, 'templateId'>): void` | 追加页面并激活；返回值不是页面 |
| `page.update(pageId: string, patch: PagePatch): void` | 修改页面属性，存在有效页面模板时尺寸与页边距由模板决定 |
| `page.copy(pageId: string): void` | 在原页后插入副本并激活；重建元素、参考线及完整布局关系的 ID |
| `page.remove(pageId: string): void` | 删除页面及相关区块；最后一页保留并提示 |
| `page.get(id: string): PageNode \| undefined` | 按 ID 查询 |
| `page.getIndex(id: string): number` | 零起始索引，缺失为 `-1` |
| `page.has(id: string): boolean` | 是否存在 |
| `page.setActive(id: string): void` | 指定后续默认操作的活动页 |

读取：`page.list: PageNode[]`、`page.active: PageNode`、`page.activeId: string`、`page.activeIndex: number`、`page.canRemove: boolean`。

```ts
store.page.add(100, 150, '标签页')
const pageId = store.page.activeId
store.template.applyToPages([pageId], 'template-none')
store.page.update(pageId, {
  background: '#ffffff',
  width: 100,
  height: 150,
  margins: { top: 8, right: 8, bottom: 8, left: 8 },
})
store.page.copy(pageId)
const copiedPageId = store.page.activeId
store.page.remove(copiedPageId)
```

尺寸、坐标和页边距单位为 mm；四边边距应为有限非负数且扣除后内容区域宽高都大于零，否则抛领域异常。边距用于分页可用区域，不会自动给绝对坐标增加偏移，也不会把静态元素限制在内容区域。`template-none` 表示不应用模板，详见[页面模板](./layout#页面模板的创建继承与应用)。

## 元素创建、查询和修改

| API 定义 | 行为 |
| --- | --- |
| `element.add(type: string, overrides?: Partial<ElementNode>, pageId?: string): ElementNode \| null` | 新建并提交历史；容器不存在返回 `null`，类型未注册抛错 |
| `element.get(id: string): ElementNode \| undefined` | 获取元素 |
| `element.find(id: string): { index: number; node: ElementNode; page: PageNode } \| null` | 获取元素及所属容器与数组索引 |
| `element.getMany(ids: string[]): ElementNode[]` | 按输入顺序查询，保留重复，跳过缺失项 |
| `element.getByPage(pageId: string, options?: { locked?: boolean; visible?: boolean }): ElementNode[]` | 按页面元素顺序返回，支持模板容器；不存在返回 `[]` |
| `element.update(id: string, patch: Partial<ElementNode>, options?: { transient?: boolean }): void` | 浅覆盖节点字段；锁定或不存在时忽略 |
| `element.updateProps(id: string, patch: Record<string, unknown>, options?: { transient?: boolean }): void` | 浅合并 `props`，并重新测量自适应尺寸；锁定或不存在时忽略 |
| `element.updateMany(patches: ElementLayoutPatch[], options?: { transient?: boolean }, baseline?: { geometry: { x: number; y: number; width: number; height: number; rotation: number; points?: { x: number; y: number }[] }; id: string }[]): ElementLayoutPatch[]` | 批量更新；返回布局规则附加产生的补丁，不是输入补丁或成功列表 |
| `element.rename(id: string, name: string): void` | 修改名称；空名称忽略 |
| `element.toggleFlag(id: string, flag: 'locked' \| 'visible'): void` | 切换锁定或输出显隐；允许解锁 |
| `element.removeIds(ids: string[]): void` | 按 ID 删除，包括锁定元素，清理区块成员及失效跟随关系 |
| `element.removeSelected(): void` | 删除选区内未锁定元素 |
| `element.duplicate(ids: string[]): void` | 同页创建新 ID 副本，偏移 `(3, 3)` mm 并选中新副本 |

`pageId` 可以是文档页 ID，也可以是页面模板的 `page.id` / `evenPage.id`；省略时使用当前编辑作用域，正在编辑模板时会写入模板。生产调用推荐显式传入容器 ID。ID 必须唯一；不要通过 `update` 更换 ID 或类型。

```ts
const node = store.element.add(
  'text',
  {
    x: 10,
    y: 12,
    width: 80,
    height: 12,
  },
  store.page.activeId,
)
if (!node) {
  throw new Error('目标页面不存在')
}
store.element.updateProps(node.id, {
  text: '订单：{{ order.number }}',
  fontSize: 14,
})
store.element.update(node.id, { x: 15, rotation: 10, opacity: 0.8 })
store.element.updateMany([{ id: node.id, patch: { y: 20 } }])
store.element.duplicate([node.id])
const duplicateIds = [...store.selection.ids]
store.element.removeIds(duplicateIds)
```

`update({ props })` 替换整个属性对象，`updateProps({ pagination })` 也会替换整个 `pagination` 子对象；嵌套更新必须先合并已有子对象。`bindings` 同样整体替换，解除绑定时从新映射中移除对应键。八种元素的属性、默认值和类型见[内置元素](./elements)。

## 对齐、分布、移动和层级

这些 action 使用当前选区，所以调用前先执行 `selection.set(ids: string[], additive?: boolean): void`。`additive: true` 对传入 ID 执行选中状态切换。`selection.clear(): void` 清空；`ctx.getSelection()` 返回 `{ ids, nodes, primary, bounds }`。

| API 定义 | 设计结果 |
| --- | --- |
| `element.align(mode: 'left' \| 'hcenter' \| 'right' \| 'top' \| 'vcenter' \| 'bottom'): void` | 单元素相对整页对齐；多元素相对选区包围盒对齐；过滤锁定元素 |
| `element.distribute(axis: 'h' \| 'v'): void` | 至少三个未锁定元素，按中心点等距分布，首尾不动 |
| `element.nudge(dx: number, dy: number): void` | 移动未锁定选区，单位 mm，点驱动元素连同顶点移动 |
| `element.reorder(offset: number): void` | 按数组索引偏移层级，正数向上、负数向下 |
| `element.sendTo(edge: 'back' \| 'front'): void` | 选区置底或置顶 |
| `element.moveByDisplayIndex(pageId: string, nodeId: string, targetDisplayIndex: number): void` | 按图层面板顺序插入；显示索引 0 为最上层，向后移动时修正移除前的插入索引 |
| `clipboard.copy(): void` / `clipboard.cut(): void` / `clipboard.paste(): void` | 复制未锁定选区；粘贴到活动作用域，生成新 ID 并偏移 `(3, 3)` mm |

```ts
store.selection.set(
  store.element.getByPage(store.page.activeId).map((node) => node.id),
)
store.element.align('left')
store.element.distribute('v')
store.element.nudge(2, 0)
store.element.sendTo('front')
store.clipboard.copy()
store.page.add(210, 297, '复用内容')
store.clipboard.paste()
```

对齐与分布应选择同一容器的元素。页面 `elements[0]` 是最底层；数组顺序影响最终输出。创建副本、复制页面和粘贴会复制完整捕获的布局关系并重建引用；只复制部分区块成员不会自动形成完整区块。剪贴板是当前实例内存数据，不是系统剪贴板。

## 历史与连续编辑

| API 定义 | 行为 |
| --- | --- |
| `history.commit(options?: { coalesce?: string }): void` | 应用布局并提交文档快照，相同快照不重复入栈；相同 `coalesce` 在 800 ms 内合并 |
| `history.undo(): void` / `history.redo(): void` | 恢复上一个 / 下一个快照，重置交互会话 |
| `history.reset(): void` | 清空历史并把当前文档作为起点 |

读取 `history.canUndo` / `history.canRedo`。历史最多保存 100 个快照。普通持久化 action 自动提交；连续输入通过 `{ transient: true }` 暂停入栈，完成后显式提交：

```ts
store.element.update(node.id, { x: 16 }, { transient: true })
store.element.update(node.id, { x: 18 }, { transient: true })
store.history.commit()
store.history.undo()
store.history.redo()
```

没有通用事务 API；不能把不支持 `transient` 的多个 action 自动合并成一步历史。需要一次性构造复杂初始文档时，先用纯数据工厂组装，再作为 `initialDocument` 加载。
