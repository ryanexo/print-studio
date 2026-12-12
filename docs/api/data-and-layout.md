# 数据与布局

本页涵盖 `Designer` 实例的数据源（`studio.dataSource`）、页面模板（`studio.template`）、循环区块（`studio.repeatGroup`）与跟随块（`studio.followBlock`）完整 API。

## 从示例数据推断数据源结构

可以通过 `studio.dataSource.infer(sampleData)` 推断示例数据对应的根类型和字段 schema，再与业务的 `key`、`label`、`sampleData` 组合成数据源：

```ts
const studio = createDesigner({ storage: false })

const sampleData = {
  orderNo: 'SO-001',
  items: [{ name: '商品 A', quantity: 2 }],
}

const { type, schema } = studio.dataSource.infer(sampleData)
studio.dataSource.upsert({
  key: 'order',
  label: '订单',
  type,
  schema,
  sampleData,
})

await studio.mount({ el: '#designer' })
```

也可以直接使用纯函数 `inferSourceSchema(sampleData)`；设计器门面上的方法与其行为一致。

- 数组字段按第一个元素推断结构。
- 空数组的 `schema` 为空数组。
- 日期格式字符串会识别为 `date`。
- 推断结果只包含 `type` 与 `schema`，不会自动生成数据源 `key`、`label` 或 `sampleData`。

## 数据源管理 studio.dataSource

<ApiParams
  label="成员"
  :rows="[
    { name: 'dataSource.list', type: 'DataSource[]', description: '全部数据源只读快照数组' },
    { name: 'dataSource.get(keyOrObject)', type: '(ref: string | { key: string }) => DataSource | undefined', description: '按 key 查询数据源' },
    { name: 'dataSource.upsert(source, originalKey?)', type: '(source: DataSource, originalKey?: string) => void', description: '新增、更新或重命名数据源；传入 originalKey 时执行重命名' },
    { name: 'dataSource.remove(keyOrObject)', type: '(ref: string | { key: string }) => void', description: '按 key 删除数据源' },
  ]"
/>

### 两种绑定形态与格式化器

- **字符串表达式**：内嵌 <span v-pre>`{{ 路径 | 格式化:参数 }}`</span>，支持嵌套对象（`order.customer.name`）和数组索引（`items[0].name`）。
- **结构化绑定**：表格 `bindings: { rows: 'items' }` 与循环区块 `collection: 'items'` 均填写不带花括号的裸路径；循环成员内可直接使用行字段、`$index`（0 起）与 `$rowNumber`（1 起）。
- **小数显示参数**：`number`、`thousand` 和 `percentage` 的参数顺序为 `:<max>:<min>:<grouping>`；`currency`、`accounting` 在前面增加 `:<symbol>`。`max`、`min` 为 `0–20`；`max` 为 `all` 时不限制位数。省略 `min` 时固定到 `max`（无上限时为 `0`）。省略 `max` 时千分位格式无上限，其他格式为 `2`。`grouping` 接受 `true` 或 `false`，省略时千分位、货币、会计分组，其他格式不分组；例如 `number:2::true` 固定 2 位并分组。
- **其他数值格式化器**：`scientific:<digits>`、`fraction:<denominator>`、`chineseNumber:<style>`、`rmbUppercase`、`excel:<pattern>`。示例和自定义格式码限制见[内置格式化器](/guide/advanced/data-binding#内置格式化器与文档变量)。
- **日期和文本格式化器**：`date:<pattern>`、`upper`、`lower`。`date` 与 `excel` 将格式名后的内容整体作为一个格式参数，因此其中可以包含 `:`。
- 格式化器的数字参数可声明 `integer: true`，使变量格式设置仅接受整数。
- **内置文档变量**：`$document.pageNumber`、`$document.pageCount`、`$document.documentName`、`$document.pageName`、`$document.now`。

## 页面模板 studio.template

页面模板（`PageTemplate`）是文档内部的多页母版，支持继承（`baseTemplateId`）、双面奇偶页（`facingPages` + `evenPage`）与表尾溢出延续（`owner: { purpose: 'overflow' }`）。使用 `studio.template.resolveFor(page, pageNumber?)` 查询当前文档页面实际生效的模板；纯输出场景使用 `printer.document.resolveTemplate(document, page, pageNumber?)`。

<ApiParams
  label="成员"
  :rows="[
    { name: 'template.list', type: 'TemplateHandle[]', description: '全部页面模板句柄数组' },
    { name: 'template.get(ref)', type: '(ref: EntityReference) => TemplateHandle | undefined', description: '查询页面模板句柄' },
    { name: 'template.create(options?)', type: '(options?: { id?: string; name?: string }) => TemplateHandle', description: '创建新的页面模板' },
    { name: 'template.import(source)', type: '(source: PageTemplate) => TemplateHandle', description: '导入已有页面模板对象' },
    { name: 'template.update(ref, patch)', type: '(ref: EntityReference, patch: TemplatePatch) => void', description: '更新 name / background / baseTemplateId / facingPages / oddPages / evenPages' },
    { name: 'template.apply(ref, pages)', type: '(ref: EntityReference, pages: EntityReference[]) => void', description: '批量将页面模板应用到目标页面' },
    { name: 'template.detach(pageRef)', type: '(pageRef: EntityReference) => void', description: '解除页面与模板关联并保留当前生效的元素与背景' },
    { name: 'template.remove(ref)', type: '(ref: EntityReference) => void', description: '删除页面模板；内置空白模板不可删除' },
    { name: 'templateHandle.page', type: 'TemplatePageHandle', description: '主模板内容页句柄（含 id / data / elements / update，无 remove）' },
    { name: 'templateHandle.evenPage', type: 'TemplatePageHandle | undefined', description: '偶数页模板内容句柄；仅在 facingPages 为 true 时使用' },
  ]"
/>

## 组的共享字段

普通图层组、跟随块和循环区块支持可选 `visible`、`locked` 和 `color`。组显隐与组锁不覆盖子元素的字段；`visible: false` 会隐藏整组成员的画布和打印内容，`color` 使用 `#RRGGBB`，仅用于图层标记。选区使用组键时，原有选中元素 API 仍返回相应的成员，`selection:changed` 的 `targetIds` 则区分直接选中的组和元素。

## 循环区块 studio.repeatGroup

<ApiParams
  label="成员"
  :rows="[
    { name: 'repeatGroup.create(options)', type: '(options: RepeatGroupOptions) => EntityHandle<RepeatGroup, RepeatGroupPatch> | undefined', description: '创建循环区块，返回区块句柄' },
    { name: 'repeatGroup.list / get(ref)', type: 'EntityHandle<RepeatGroup, RepeatGroupPatch>[] / (ref: EntityReference) => ...', description: '查询全部或单个循环区块句柄' },
    { name: 'repeatGroup.update(ref, patch)', type: '(ref: EntityReference, patch: RepeatGroupPatch) => void', description: '更新除 id / pageId 外的配置字段' },
    { name: 'repeatGroup.remove(ref, deleteElements?)', type: '(ref: EntityReference, deleteElements?: boolean) => void', description: '删除循环区块；默认保留成员元素，传 true 时连同成员删除' },
  ]"
/>

```ts
interface RepeatGroupOptions {
  pageId: string // 必填
  elementIds: string[] // 必填，同页成员元素 ID 列表
  id?: string
  name?: string
  collection?: string // 裸数组路径，如 'items'，默认 ''
  direction?: 'grid' | 'page' | 'vertical' // 默认 'vertical'
  columns?: number // direction 为 'grid' 时的列数，默认 2
  gapX?: number // mm，默认 2
  gapY?: number // mm，默认 2
  positionMode?: 'fixed' | 'flow' // 'flow' 时后续内容上移跟随
}
```

## 跟随块 studio.followBlock

<ApiParams
  label="成员"
  :rows="[
    { name: 'followBlock.create(options)', type: '(options: FollowBlockOptions) => EntityHandle<FollowBlock, FollowBlockPatch> | undefined', description: '创建跟随块；必填 pageId / elementIds / target，可选 id / name / gap' },
    { name: 'followBlock.list / get(ref)', type: 'EntityHandle<FollowBlock, FollowBlockPatch>[] / (ref: EntityReference) => ...', description: '查询全部或单个跟随块句柄' },
    { name: 'followBlock.update(ref, patch)', type: '(ref: EntityReference, patch: FollowBlockPatch) => void', description: '更新 name / gap / target' },
    { name: 'followBlock.remove(ref)', type: '(ref: EntityReference) => void', description: '删除跟随关系，保留成员元素' },
  ]"
/>

```ts
interface FollowBlockOptions {
  pageId: string
  elementIds: string[]
  target:
    | { kind: 'element'; id: string }
    | { kind: 'repeatGroup'; id: string }
    | { kind: 'followBlock'; id: string }
  id?: string
  name?: string
  gap?: number // mm，非负，默认 0
}
```
