# 页面模板、循环区块与跟随布局

::: v-pre

## 页面模板的创建、继承与应用

`PageTemplate` 是页面级复用结构，`PrintDocument` 是完整打印文档。页面通过 `templateId` 实时引用模板；模板元素不复制进 `page.elements`，输出时与页面自身元素组合。模板元素在页面自身元素下方。

```ts
import type { PageNode, PageTemplate } from 'print-studio/core'

type TemplatePatch = Partial<
  Pick<
    PageTemplate,
    | 'background'
    | 'baseTemplateId'
    | 'evenPages'
    | 'facingPages'
    | 'name'
    | 'oddPages'
  >
>
type TemplatePagePatch = Partial<
  Pick<PageNode, 'background' | 'height' | 'margins' | 'name' | 'width'>
>
```

| API 定义 | 行为 |
| --- | --- |
| `template.create(): PageTemplate` | 新建空模板，参考活动页尺寸 |
| `template.createFromPage(): PageTemplate \| null` | 从活动页复制元素和参考线，生成新 ID；不搬迁区块关系 |
| `template.import(source: PageTemplate): PageTemplate` | 导入深拷贝；同 ID 已存在则返回原对象，不覆盖 |
| `template.rename(id: string, name: string): void` | 修改模板及容器名称 |
| `template.update(id: string, patch: TemplatePatch): void` | 修改继承、背景、奇偶页配置；循环继承抛领域异常 |
| `template.enterEdit(id: string): void` | 进入模板作用域，供容器属性编辑使用 |
| `template.activatePage(pageId: string): void` | 在当前模板的奇偶容器间切换 |
| `template.updatePage(pageId: string, patch: TemplatePagePatch): void` | 仅修改当前编辑模板中的容器，同步引用页尺寸与边距 |
| `template.exitEdit(): void` | 退出模板编辑作用域 |
| `template.applyToPages(pageIds: string[], templateId: string): void` | 批量引用模板并同步有效纸张尺寸和边距 |
| `template.detach(pageId: string): void` | 将有效模板元素复制为页面元素并设置不应用模板，保留外观 |
| `template.remove(id: string): void` | 删除模板，引用页恢复空白模板，解除其他模板对此模板的继承；内置模板禁止删除 |
| `template.syncPageDimensions(pageIds: string[]): void` | 同步指定对页模板引用页的尺寸 |

查询：`template.list: PageTemplate[]`、`get(id): PageTemplate | undefined`、`getByPage(pageId): PageTemplate | undefined`、`isContainer(pageId): boolean`、`usageCount(id): number`。`resolveFor(page, pageNumber?): PageTemplate | undefined` 返回解析继承和奇偶规则后的模板，其中 `page` 参数为 `Pick<PageNode, 'templateId'> & Partial<Pick<PageNode, 'id'>>`；`pageNumber` 从 1 开始。`effectiveTemplate(page)` 忽略内置空白模板，`effectiveBackground(page: PageNode): string` 返回实际背景。

```ts
const base = store.template.create()
store.template.rename(base.id, '通用页眉页脚')
store.template.enterEdit(base.id)
store.template.updatePage(base.page.id, {
  width: 210,
  height: 297,
  margins: { top: 25, right: 10, bottom: 20, left: 10 },
})
const header = store.element.add(
  'text',
  { x: 10, y: 8, width: 160 },
  base.page.id,
)
if (header) {
  store.element.updateProps(header.id, { text: '{{ $document.documentName }}' })
}
store.template.exitEdit()
const invoice = store.template.create()
store.template.update(invoice.id, {
  baseTemplateId: base.id,
  background: '#ffffff',
})
store.template.applyToPages(
  store.page.list.map((page) => page.id),
  invoice.id,
)
```

派生模板的纸张尺寸以自身容器为准，继承叠加祖先元素并查找有效背景；不会自动继承祖先容器的尺寸配置。修改尺寸必须编辑实际应用的模板。

`templateId: undefined` 等同于内置空白模板 `'template-blank'`（该模板可编辑，也会影响引用页）；`'template-none'` 表示不引用任何模板。恢复空白模板用 `applyToPages(ids, 'template-blank')`；取消引用且移除模板外观用 `applyToPages(ids, 'template-none')`；取消引用且保留当前外观用 `detach(pageId)`。这两个标识是当前文档格式值，未作为常量从公共包导出。

### 奇偶页与对页模板

`PageTemplate` 的可选字段：`baseTemplateId?: string`、`background?: string`、`builtin?: boolean`、`oddPages?: boolean`、`evenPages?: boolean`、`facingPages?: boolean`、`evenPage?: PageNode`。`page.id === template.id`；自动生成的偶页容器为 `${template.id}-even`。

```ts
store.template.update(invoice.id, { facingPages: true })
store.template.enterEdit(invoice.id)
const facing = store.template.get(invoice.id)
if (facing?.evenPage) {
  store.template.updatePage(facing.evenPage.id, {
    width: 210,
    height: 297,
    margins: { top: 25, right: 15, bottom: 20, left: 10 },
  })
  const footer = store.element.add(
    'text',
    { x: 10, y: 282 },
    facing.evenPage.id,
  )
  if (footer) {
    store.element.updateProps(footer.id, {
      text: '第 {{ $document.pageNumber }} 页',
    })
  }
}
store.template.exitEdit()
```

`facingPages: true` 自动创建空的 `evenPage`，并把 `oddPages` / `evenPages` 重置为 `true`；奇页使用 `page`，偶页使用 `evenPage`。按最终输出页号判断，因此自动分页也生效。只作用于奇页可另调用 `update(id, { oddPages: true, evenPages: false })`。模板被奇偶规则禁用时，该页沿用自身布局和背景。

纯数据构建可用 `createTemplate(name?, reference?)`，把结果加入 `document.templates`，将其 ID 写入页面。`reference` 是 `{ width: number; height: number; margins?: PageMargins }`。导入有继承关系的模板时先导入祖先，再导入子模板；自定义元素先注册。页面模板用于页眉页脚等静态复用内容，循环区块与跟随区块应定义在文档页面上。

## 循环区块

`RepeatGroup` 将同页多个扁平元素作为一个版式单元，按数组数据复制。它不创建嵌套容器，也不是持久化的普通分组。

```ts
import type { RepeatGroup } from 'print-studio/core'

type RepeatPatch = Partial<Omit<RepeatGroup, 'id' | 'pageId'>>
```

| API 定义 | 行为 |
| --- | --- |
| `repeatGroup.create(pageId: string, elementIds: string[]): RepeatGroup \| null` | 创建区块并选中成员；无页面、无成员或成员已参与区块时返回 `null` |
| `repeatGroup.update(id: string, patch: RepeatPatch): void` | 设置集合、排布或成员；不存在时忽略 |
| `repeatGroup.remove(id: string, deleteElements?: boolean): void` | 默认只解散区块；`true` 同时删除成员 |
| `repeatGroup.find(id: string): RepeatGroup \| undefined` | 按 ID 查询 |
| `repeatGroup.findByElement(elementId: string): RepeatGroup \| undefined` | 查询元素所属区块 |
| `repeatGroup.getByPage(pageId: string): RepeatGroup[]` | 查询页面区块 |
| `repeatGroup.getByElements(elementIds: string[]): RepeatGroup[]` | 按输入首次遇到顺序去重 |
| `repeatGroup.getMembers(id: string): ElementNode[]` | 按页面元素顺序返回实际成员 |

读取 `repeatGroup.list`、`repeatGroup.activePageGroups`；`repeatGroup.selected: RepeatGroup | null` 仅在选区与某区块成员完全一致时返回该区块。

| 字段 | 类型 | 配置与默认值 |
| --- | --- | --- |
| `id` / `pageId` | `string` | 区块 ID / 文档页面 ID |
| `name` | `string` | 显示名称 |
| `elementIds` | `string[]` | 非空、唯一、属于同一文档页；不能与其他循环或跟随区块重叠 |
| `collection` | `string` | 数组路径，例如 `items` 或 `order.items`，创建后必须设置，默认 `''` |
| `direction` | `'vertical' \| 'grid'` | 默认 `vertical` |
| `columns` | `number` | 网格列数，默认 `2`，建议正整数 |
| `gapX` / `gapY` | `number` | mm，默认均为 `2`，建议有限非负数 |
| `positionMode` | `'fixed' \| 'flow'`，可选 | 缺省按 `fixed` 处理 |

```ts
const label = store.element.add(
  'text',
  { x: 10, y: 30, width: 55, height: 12 },
  pageId,
)
if (!label) {
  throw new Error('目标页面不存在')
}
store.element.updateProps(label.id, { text: '{{ name }}：{{ quantity }}' })
const group = store.repeatGroup.create(pageId, [label.id])
if (!group) {
  throw new Error('无法创建循环区块，请检查成员关系')
}
store.repeatGroup.update(group.id, {
  name: '商品标签',
  collection: 'items',
  direction: 'grid',
  columns: 3,
  gapX: 5,
  gapY: 3,
  positionMode: 'flow',
})
```

打印传入 `{ items: [{ name: '纸张', quantity: 2 }, { name: '墨盒', quantity: 1 }] }`。成员中的 `{{ name }}`、`{{ quantity }}` 相对当前数组项求值；`{{ $index }}` 是从 0 开始的循环序号。集合路径是纯路径，不含花括号；空数组不生成副本，集合不是数组时产生告警。

区块包围盒由原型成员确定，网格按包围盒宽高及间距排布；容纳不下请求列数会减少列数并给出告警。`fixed` 续页沿用原型 Y，`flow` 从内容区域顶部排布；单份区块无法放入内容区域会抛 `DesignerException`。API 不替你校验全部成员归属，宿主提交前应确保同页、唯一、未被其他区块占用。独立文档构建时直接将完整 `RepeatGroup` 加入 `document.repeatGroups` 即可。

## 跟随区块

跟随区块用于“明细结束后放签字区域”“正文后放备注”等场景。它跟随目标最终展开位置，可跨页整体放置成员，并保留成员间相对位置。

```ts
import type { FollowBlock, LayoutTarget } from 'print-studio/core'

type FollowPatch = Pick<FollowBlock, 'gap' | 'name' | 'target'>
```

`LayoutTarget` 是 `{ kind: 'element' | 'repeatGroup' | 'followBlock'; id: string }` 的判别联合；ID 为对应元素或区块 ID。

| API 定义 | 行为 |
| --- | --- |
| `followBlock.create(pageId: string, elementIds: string[], target: LayoutTarget, gap?: number, name?: string): FollowBlock \| undefined` | 默认间距 `2` mm；无效时提示并返回 `undefined` |
| `followBlock.update(id: string, patch: FollowPatch): boolean` | 必须提供 `gap`、`name`、`target` 三个字段；校验失败或不存在返回 `false` |
| `followBlock.remove(id: string): void` | 移除布局关系，保留成员；清理依赖该区块的失效跟随关系 |
| `followBlock.find(id: string): FollowBlock \| undefined` | 按 ID 查询 |
| `followBlock.getByPage(pageId: string): FollowBlock[]` | 页面区块 |
| `followBlock.getByElements(elementIds: string[]): FollowBlock[]` | 按输入首次遇到顺序去重 |
| `followBlock.syncGaps(movedElementIds: readonly string[]): void` | 按手动移动的成员位置重算间距；内置布局规则自动调用 |

读取 `followBlock.list: FollowBlock[]`、`followBlock.selected: FollowBlock | undefined`。`FollowBlock` 必填字段为 `id`、`pageId`、`name`、`elementIds`、`target`、`gap`，其中 `gap` 为有限非负 mm。

```ts
const signature = store.element.add(
  'text',
  { x: 10, y: 70, width: 100 },
  pageId,
)
if (!signature) {
  throw new Error('目标页面不存在')
}
store.element.updateProps(signature.id, { text: '收货人签字：____________' })
const follow = store.followBlock.create(
  pageId,
  [signature.id],
  { kind: 'repeatGroup', id: group.id },
  5,
  '签收区域',
)
if (!follow) {
  throw new Error('跟随布局无效')
}
const updated = store.followBlock.update(follow.id, {
  gap: 8,
  name: follow.name,
  target: { ...follow.target },
})
```

这里延续上节的 `pageId` 和 `group`。目标为表格等可分页元素时使用 `{ kind: 'element', id: table.id }`，签字区域会跟随最后一块；目标为另一个跟随区块时使用 `kind: 'followBlock'`，可组合跟随链。

所有成员与目标必须在同一文档页。成员非空且唯一，不能与其他区块共用元素；目标不能是任何区块内部的单个成员，应该引用所属区块；禁止自身引用和依赖环。跟随区块没有独立增删成员 action，成员变化时移除旧关系再创建新关系。数据模型直接构造的无效关系在输出校验时会抛错；反序列化会清理失效关系。

## 自定义设计布局规则

```ts
import type { ElementLayoutPatch, PrintDocument } from 'print-studio/core'

type LayoutRule = (
  document: PrintDocument,
  movedElementIds: readonly string[],
) => ElementLayoutPatch[]
```

`layout.register(id: string, rule: LayoutRule): () => void` 安装规则并返回恢复先前规则的清理函数。`layout.apply(movedElementIds?: readonly string[]): ElementLayoutPatch[]` 按注册顺序将补丁写入文档，返回已应用补丁；自身不提交历史，普通元素 action 与 `history.commit()` 会触发布局。

```ts
import type { DesignerPlugin } from 'print-studio/vue'

const fixedTitlePlugin: DesignerPlugin = {
  name: 'business:fixed-title',
  setup(ctx) {
    return ctx
      .store()
      .layout.register('business:title-position', (document) => {
        const title = document.pages[0]?.elements.find(
          (node) => node.name === '固定标题',
        )
        if (!title || title.x === 10) {
          return []
        }
        return [{ id: title.id, patch: { x: 10 } }]
      })
  },
}
```

规则应返回稳定且幂等的补丁，不在计算中调用其他修改 action。此注册只作用于设计器模型，结果通过快照保存；独立打印实例不会运行设计器插件。输出时需要随数据变化的布局应使用文档区块或自定义元素 `measureSize` / `paginate`，见[扩展指南](./extensions)。

:::
