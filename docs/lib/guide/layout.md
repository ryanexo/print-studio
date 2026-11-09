<script setup>
import ExampleFrame from '../.vitepress/components/example-frame.vue'
</script>

# 页面模板与布局

页面模板让多个页面共用页眉、页脚与背景；循环区块把一组元素按数据重复排布；跟随区块让内容跟在动态内容之后。三者是处理页眉页脚、明细列表、标签网格与签字区的核心布局能力。

<ExampleFrame example="layout" title="页面模板与循环标签练习" />

## Demo：创建页眉页脚、继承与奇偶页

<<< ../examples/layout.ts

`createBooklet()` 返回 `studio`、基础模板 `base`、双面模板 `booklet` 和两个页面。基础模板提供公共页脚，派生模板按奇偶页配置不同页眉。`template.page.elements` 和 `template.evenPage.elements` 与普通页面使用相同元素 API，无需切换编辑模式。

启用 `facingPages: true` 后才会创建偶数页容器，读取 `evenPage` 时仍应判断是否存在。奇偶页按最终输出页序生效，不是页面名称中的数字。

## 模板配置、应用、解除、导入与删除

以下接续 `createBooklet()`：

```ts
const { studio, base, booklet, page, secondPage } = createBooklet()
studio.template.update(booklet, { name: '正式报告', background: '#fffdf5' })
booklet.update({ facingPages: false, oddPages: true, evenPages: false })
booklet.update({ oddPages: true, evenPages: true })
studio.template.apply(booklet.id, [page.id, secondPage])
console.log(studio.template.get(booklet.id)?.data, studio.template.list)
studio.template.detach(secondPage)
booklet.update({ baseTemplateId: '' })
const savedTemplate = booklet.data
if (savedTemplate) {
  const other = createPrintStudio({ storage: false })
  const imported = other.template.import(savedTemplate)
  const destination = other.page.active ?? other.page.create()
  other.template.apply(imported, [destination])
  other.dispose()
}
studio.template.remove(booklet)
base.remove()
```

本节片段需从 `print-studio` 导入 `createPrintStudio`，从本页示例文件导入 `createBooklet`。`detach` 接收普通页面引用，解除该页关联，并将模板主页面的元素复制到普通页面，保留模板背景。此操作不能视为对奇偶页与继承内容的完整视觉固化；复杂模板建议先复制文档并检查解除后的输出。删除模板则不复制模板元素，普通页面原有内容保留，受影响页面回到空白模板语义。内置空白模板不可删除。

`template.import` 接收 `PageTemplate` 快照。同 ID 已存在时返回已有模板，不覆盖；需要更新时使用 `update` 和页面元素 API。导入有继承关系的模板时先导入基础模板，禁止循环继承。清除继承使用 `baseTemplateId: ''`。

模板背景用 `template.update({ background })` 配置，`background: ''` 取消模板级背景覆盖。模板页面尺寸、边距用 `template.page.update` 配置；双面模板同时检查偶数页配置。应用模板后注意页面有效尺寸和边距，为页眉页脚留出空间。

## Demo：纵向循环明细

```ts
import { createPrintStudio } from 'print-studio'

const studio = createPrintStudio({ storage: false })
const page = studio.page.active ?? studio.page.create()
const row = page.elements.add({
  type: 'text',
  x: 10,
  y: 25,
  width: 180,
  height: 12,
  props: { text: '{{ name }} × {{ quantity }}', autoHeight: true },
})
const group = studio.repeatGroup.create({
  pageId: page.id,
  elementIds: [row.id],
  name: '发货明细',
  collection: 'items',
  direction: 'vertical',
  columns: 1,
  gapX: 0,
  gapY: 3,
  positionMode: 'flow',
})
if (!group) {
  throw new Error('明细循环创建失败')
}
const result = await studio.toHTML({
  items: [
    { name: '纸张', quantity: 2 },
    { name: '墨盒', quantity: 1 },
  ],
})
console.log(result.warnings)
```

循环以原元素为一份样板，按数组项复制。数组项内字段直接用相对路径，根数据仍可通过 `order.number` 等路径读取。静态非成员内容可能在续页重复，适合页标题；只希望在明细末尾出现的内容应建立跟随。

## Demo：网格标签、循环后的汇总与跟随链

运行本页完整示例中的 `createLabelsWithFollowChain()`，再输出：

```ts
const { studio, repeat, summary, finalBlock } = createLabelsWithFollowChain()
const result = await studio.toHTML({
  batch: { number: 'B-001' },
  items: Array.from({ length: 40 }, (_, index) => {
    return {
      name: `商品 ${index + 1}`,
      price: 19.9,
      url: `https://example.com/p/${index + 1}`,
    }
  }),
})
console.log(result.warnings)
studio.repeatGroup.update(repeat, { columns: 3, gapY: 5 })
studio.followBlock.update(summary, { gap: 10, name: '批次说明' })
console.log(studio.repeatGroup.get(repeat.id)?.data)
console.log(studio.followBlock.get(finalBlock.id)?.data)
```

`grid` 按 `columns` 排列，`gapX/gapY` 为副本间距；需保证列宽之和与间距落在页面内容范围内。`vertical` 纵向排列。`positionMode: 'fixed'` 续页沿用原 Y，`flow` 从续页内容区域顶部开始。留出上下边距可避免动态内容覆盖页眉页脚。

## Demo：长文本后跟签字区域

```ts
const page = studio.page.create({ name: '通知及回执' })
const body = page.elements.add({
  type: 'text',
  x: 15,
  y: 20,
  width: 180,
  height: 20,
  props: { text: '{{ notice.body }}', autoHeight: true },
})
const signature = page.elements.add({
  type: 'text',
  x: 15,
  y: 50,
  width: 150,
  height: 12,
  props: { text: '签字：________________' },
})
const block = studio.followBlock.create({
  pageId: page.id,
  elementIds: [signature.id],
  target: { kind: 'element', id: body.id },
  gap: 6,
  name: '回执',
})
if (!block) {
  throw new Error('跟随配置无效')
}
block.update({ gap: 10 })
```

目标 `kind` 可为 `element`、`repeatGroup`、`followBlock`，分别传对应 ID。跟随区块保持成员相对位置，在目标输出尾部加上 `gap` 排列；表格跨页后签字可跟随表格元素，见[完整订单](./recipe)。自适应文本改变高度，但不应假设任意长文本都能按文字内容自动拆页。

## 成员约束与删除语义

成员必须是同一普通页面上的不同元素，不能为空；元素不能同时属于多个循环区块，也不能同时作为循环与跟随成员。跟随目标必须在同页，不能形成环。目标若属于另一区块，应引用该区块，不能引用它内部的元素。

循环区块可用 `update({ elementIds })` 替换成员。跟随区块的 facade 更新只支持 `name/gap/target`；更换成员需删除原区块再创建。设计器界面提供「加入已有跟随组」命令，可把同页元素加入现有跟随区块（支持撤销、重做，并触发 `follow-block:updated`），facade 不提供该方法。创建区块可能返回 `undefined`，必须检查；无效跟随更新可能保留原配置，需要时重新读取 `data` 确认。

```ts
studio.repeatGroup.remove(repeat)
studio.followBlock.remove(summary)
```

上述操作仅解除区块，保留成员元素。删除跟随目标可能同时清理后续失效跟随关系。循环区块连成员一起删除用：

```ts
studio.repeatGroup.remove(repeat, true)
```

此删除方式与上一段是两种选择，应在区块仍存在时调用。句柄 `repeat.remove()` 默认保留元素；跟随区块没有连元素删除参数，需通过所属 `page.elements.remove` 删除成员。删除页面、目标或成员后重新查询受影响区块，避免继续使用已失效句柄。
