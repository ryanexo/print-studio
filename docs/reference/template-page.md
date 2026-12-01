# 页面模板与布局扩展

「页面模板」（PageTemplate）是文档内部的主页机制：多个页面共用页眉、页脚、背景等内容，与「模板库」（整份文档的可复用副本）是两个概念。

独立读取文档时，可从 `@printstack/print-studio/core` 导入 `resolveDocumentTemplate(document, page, pageNumber?)`，读取指定页面实际应用的页面模板（考虑继承和奇偶页）。页码从 1 开始，省略时按文档内的页面位置推断；没有适用模板时返回 `undefined`。

在设计器的「添加页面」和「页面设置」对话框中，选择「不使用模板」可独立设置页面尺寸、背景及页边距。对已有页面应用此选项后，模板元素不再显示，页面自身的元素不变。使用模板时，这些布局设置由模板控制；点击「修改模板设置」进入模板编辑，返回后会恢复原对话框和未应用的表单内容。

## template API

<ApiParams
  label="成员"
  :rows="[
    { name: 'template.list', type: 'TemplateHandle[]', description: '全部模板句柄' },
    { name: 'template.get(ref)', type: '(ref) => TemplateHandle | undefined', description: '查询模板句柄' },
    { name: 'template.create(options?)', type: &quot;(options?: { id?; name? }) => TemplateHandle&quot;, description: '创建模板' },
    { name: 'template.import(source)', type: '(source: PageTemplate) => TemplateHandle', description: '导入模板对象' },
    { name: 'template.update(ref, patch)', type: '(ref, patch: TemplatePatch) => void', description: '更新模板；TemplatePatch 为部分 name/background/baseTemplateId/facingPages/oddPages/evenPages' },
    { name: 'template.apply(ref, pages)', type: '(ref: EntityReference, pages: EntityReference[]) => void', description: '批量应用模板到页面' },
    { name: 'template.detach(pageRef)', type: '(pageRef: EntityReference) => void', description: '解除关联并保留当前生效的模板元素和背景' },
    { name: 'template.remove(ref)', type: '(ref: EntityReference) => void', description: '删除模板；内置空白模板不可删除' },
    { name: 'templateHandle.page', type: 'TemplatePageHandle', description: '主模板页面句柄' },
    { name: 'templateHandle.evenPage', type: 'TemplatePageHandle | undefined', description: '偶数页句柄；facingPages 开启时使用' },
  ]"
/>

`TemplatePageHandle` 的形状为 `{ readonly data: PageNode | undefined; readonly elements: ElementsFacade; readonly id: string; update(patch: TemplatePagePatch): void }`：只有 `data / elements / id / update`，没有 `remove()`（模板内容跟随模板生命周期）；`TemplatePagePatch` 为不含 `templateId` 的部分页面字段。

## 示例：公司抬头与页码

```ts
const stationery = studio.template.create({ name: '公司抬头与页码' })
stationery.page.update({
  width: 210,
  height: 297,
  margins: { top: 25, right: 10, bottom: 20, left: 10 },
})
stationery.page.elements.add({
  type: 'text',
  x: 10,
  y: 8,
  width: 190,
  height: 10,
  props: { text: '示例公司 · {{ $document.documentName }}', fontSize: 16 },
})
stationery.page.elements.add({
  type: 'text',
  x: 10,
  y: 283,
  width: 190,
  height: 8,
  props: {
    text: '第 {{ $document.pageNumber }} / {{ $document.pageCount }} 页',
    textAlign: 'center',
    fontSize: 9,
  },
})

// 应用到页面；渲染时模板元素显示在页面元素下方
studio.template.apply(stationery, [page, labelPage])
```

模板继承：`update(ref, { baseTemplateId })` 建立继承链（含环形检测）；`facingPages: true` 时可用 `evenPage` 定义偶数页变体。

在设计器的模板编辑栏中，背景颜色可通过颜色选择器调整或复制；关闭选择器后，连续调色作为一次操作记录，可撤销。点击重置按钮会清除模板指定背景，继承基础模板或模板页面背景。

## 循环区块 repeatGroup

把一组元素按数据数组展开：每条数据平铺一份成员元素，超页自动分页。商品标签、货架标签类场景的核心机制。

<ApiParams
  label="成员"
  :rows="[
    { name: 'repeatGroup.create(options)', type: '(options: RepeatGroupOptions) => EntityHandle<RepeatGroup, RepeatGroupPatch> | undefined', description: '创建循环区块' },
    { name: 'repeatGroup.list / get(ref)', type: 'EntityHandle<RepeatGroup, RepeatGroupPatch>[] / (ref: EntityReference) => EntityHandle<RepeatGroup, RepeatGroupPatch> | undefined', description: '查询' },
    { name: 'repeatGroup.update(ref, patch)', type: '(ref: EntityReference, patch: RepeatGroupPatch) => void', description: '更新；除 id/pageId 外的部分字段' },
    { name: 'repeatGroup.remove(ref, deleteElements?)', type: '(ref: EntityReference, deleteElements?: boolean) => void', description: '删除区块；默认保留成员元素；true 连成员删除' },
  ]"
/>

```ts
interface RepeatGroupOptions {
  pageId: string // 必填
  elementIds: string[] // 必填，成员元素 ID
  id?: string
  name?: string
  collection?: string // 绑定数组路径，如 'items'，默认 ''
  direction?: 'grid' | 'page' | 'vertical' // 默认 'vertical'；grid 网格平铺，page 每条数据独占一页并保持设计位置
  columns?: number // grid 列数，默认 2
  gapX?: number // mm，默认 2
  gapY?: number // mm，默认 2
  positionMode?: 'fixed' | 'flow' // flow 时后续内容上移
}
```

成员元素内直接使用行字段（<span v-pre>`{{ name }}`</span>）与 `$index`。

## 跟随块 followBlock

让元素（如签字区）始终跟随目标内容（如跨页表格）的末尾：

<ApiParams
  label="成员"
  :rows="[
    { name: 'followBlock.create(options)', type: '(options) => EntityHandle<FollowBlock, FollowBlockPatch> | undefined', description: '创建跟随块；必填 pageId/elementIds/target；可选 id/name/gap' },
    { name: 'followBlock.list / get(ref)', type: 'EntityHandle<FollowBlock, FollowBlockPatch>[] / (ref: EntityReference) => EntityHandle<FollowBlock, FollowBlockPatch> | undefined', description: '查询' },
    { name: 'followBlock.update(ref, patch)', type: '(ref: EntityReference, patch: FollowBlockPatch) => void', description: '更新部分 name/gap/target' },
    { name: 'followBlock.remove(ref)', type: '(ref: EntityReference) => void', description: '删除关系，保留元素' },
  ]"
/>

```ts
studio.followBlock.create({
  pageId: page.id,
  elementIds: [signature.id],
  target: { kind: 'element', id: table.id }, // element | followBlock | repeatGroup
  gap: 5, // mm，非负
  name: '签收区域',
})
```

## 表尾溢出延续

长表格超出页高时把溢出行延续到专属页面：配置表格 `overflow: { templateId }` 指向一个 `owner: { purpose: 'overflow' }` 的页面模板，模板内放置与主表同构的延续表（`requiredElements` 声明必需元素）。内置发票模板是完整示例（主票面 240×140 mm + 延续清单 210×297 mm）。
