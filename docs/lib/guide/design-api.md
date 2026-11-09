<script setup>
import ExampleFrame from '../.vitepress/components/example-frame.vue'
</script>

# 页面与元素

页面承载元素，元素是可编辑对象。本页覆盖页面与元素的创建、查询、更新、删除，选区与批量排版，以及连续输入与撤销的提交方式。各元素类型的属性配置见[内置元素](./elements)。

<ExampleFrame example="studio" title="页面与元素操作练习" />

以下片段默认已通过 `createPrintStudio({ storage: false })` 获得 `studio`。完整可复制示例见本页末尾。

## 页面：创建、查询、配置、复制与删除

```ts
const page = studio.page.create({
  name: 'A4 横版',
  width: 297,
  height: 210,
  background: '#ffffff',
  margins: { top: 15, right: 10, bottom: 15, left: 10 },
})
studio.page.setActive(page)
page.update({ name: '发货单', width: 210, height: 297 })
studio.page.update(page.id, { background: '#fffdf5' })
console.log(
  studio.page.active?.id,
  studio.page.list.map((item) => item.data),
)
const found = studio.page.get(page.id)
const copy = studio.page.duplicate(page)
if (copy) {
  copy.update({ name: '存根联' })
  copy.remove()
}
```

`create` 支持指定唯一 `id`。引用参数可传 ID、`{ id }` 或创建得到的句柄。`duplicate` 找不到源页时返回 `undefined`。页面删除会清理所属元素与失效区块；不能删除最后一页。批量清空页面内容使用 `page.elements.clear()`。

## 元素：创建、查询、更新与删除

```ts
const page = studio.page.active ?? studio.page.create()
const title = page.elements.add({
  type: 'text',
  name: '标题',
  x: 10,
  y: 12,
  width: 180,
  height: 12,
  props: { text: '采购订单', fontSize: 18 },
})
title.update({ x: 15, rotation: 5, opacity: 0.9 })
page.elements.updateProps(title, { text: '采购订单（正式）', color: '#164b85' })
page.elements.rename(title, '正式标题')
page.elements.update(title, { locked: true, visible: true })
page.elements.toggleFlag(title, 'locked')
page.elements.toggleFlag(title, 'visible')
page.elements.update(title, { visible: true })
console.log(page.elements.get(title.id)?.data, page.elements.list)
const copies = page.elements.duplicate(title)
for (const copy of copies) {
  copy?.remove()
}
title.remove()
```

`add()` 未给 `type` 时使用实例的 `defaultElementType`（默认 `text`）。未提供 `props` 时采用元素默认属性；显式传入 `props` 会替换整组属性，归一化钩子不保证补齐所有默认样式。仅调整部分属性时先 `add`，再 `updateProps`，运行示例见本页顶部的 Playground。`updateProps` 合并顶层属性键；嵌套对象和数组应提交完整的新值。`update({ props })` 同样替换整组属性。元素类型和 ID 不能通过 `update` 修改。

`locked` 控制编辑锁定，`visible: false` 隐藏元素并使其不参与可见输出。使用实体方法操作时不需要先选中元素；`edit` 操作面向当前选区。

## 图层与批量排版

```ts
const page = studio.page.active ?? studio.page.create()
const first = page.elements.add({ type: 'text', x: 10, y: 20 })
const second = page.elements.add({ type: 'text', x: 30, y: 45 })
const third = page.elements.add({ type: 'text', x: 20, y: 90 })
studio.page.setActive(page)
studio.selection.set([first, second, third])
studio.edit.align('left')
studio.edit.distribute('v')
studio.edit.nudge(5, 0)
studio.edit.sendTo('front')
studio.edit.reorder(-1)
page.elements.move(first, 0)
console.log(studio.selection.ids, studio.selection.nodes)
studio.selection.clear()
```

对齐参数为 `left/right/top/bottom/hcenter/vcenter`；单选相对页面，多选相对选区。分布 `h` 为水平、`v` 为垂直，至少准备三个元素。`move(element, displayIndex)` 按图层显示位置移动，`0` 为最上层；`reorder(1)` 向前一层，`-1` 向后一层。

## Demo：跨页复制、剪切、粘贴与删除

<<< ../examples/lifecycle.ts

`editSelection()` 展示完整选区操作。`selection.all()` 选择当前活动容器的元素；跨页粘贴前切换活动页，粘贴后可通过 `selection.ids` 获取新对象 ID。`edit.duplicate()` 直接创建副本，`copy/paste` 使用实例剪贴板。

## 连续输入与撤销

```ts
const page = studio.page.active ?? studio.page.create()
const title = page.elements.add({ props: { text: '调整中的标题' } })
page.elements.update(title, { x: 15 }, { transient: true })
page.elements.update(title, { x: 20 }, { transient: true })
page.elements.updateProps(title, { fontSize: 18 }, { transient: true })
studio.history.commit()
if (studio.history.canUndo) {
  studio.history.undo()
}
if (studio.history.canRedo) {
  studio.history.redo()
}
```

普通更新自动记录历史。`transient` 适合滑块、拖拽、连续输入，在结束时提交一次；它不提供失败自动回滚。不要在批量修改已经各自记录历史后再期待 `commit()` 将其合并。句柄的 `update` 不接收 `transient`，需要用所属 `elements.update/updateProps`。
