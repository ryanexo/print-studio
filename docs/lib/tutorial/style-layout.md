# 5. 样式与层级

元素的视觉样式分布在两处：通用字段（所有元素共有）与类型专属 `props`。

## 通用视觉字段

<ApiTable
  label="字段"
  :defaults="true"
  :rows="[
    { name: 'x / y', type: 'number', summary: '位置', default: '0', description: 'mm，页面左上角原点' },
    { name: 'width / height', type: 'number', summary: '尺寸', default: '元素 defaultSize', description: 'mm' },
    { name: 'rotation', type: 'number', summary: '旋转', default: '0', description: '度，绕中心顺时针；点驱动元素恒 0' },
    { name: 'opacity', type: 'number', summary: '不透明度', default: '1', description: '0–1' },
    { name: 'visible / locked', type: 'boolean', summary: '显隐 / 锁定', default: 'true / false', description: '锁定只约束画布交互，不影响选中与代码更新' },
  ]"
/>

```ts
const el = page.elements.add({
  type: 'rect',
  x: 10, y: 40, width: 80, height: 30,
  props: { fill: '#f0f7ff' },
})

el.update({ rotation: 10, opacity: 0.7 })       // 通用字段
page.elements.updateProps(el, { fill: '#fff4cc' }) // props
```

## 叠放顺序（层级）

`elements` 数组索引即叠放顺序，**索引 0 在最底层**：

```ts
page.elements.list           // 按叠放顺序的句柄数组
page.elements.move(el, 0)    // 移到最底层
studio.edit.sendTo('front')  // 选区置顶（需先 selection.set([el])）
studio.edit.reorder(1)       // 选区叠放索引 +1
```

## 对齐与分布

```ts
studio.selection.set([a, b])
studio.edit.align('hcenter')      // left/right/top/bottom/hcenter/vcenter
studio.edit.distribute('h')       // h/v 等距分布
studio.edit.nudge(0, 4)           // 选区微移 mm
studio.selection.clear()
```

## 批量排版

```ts
// 复制：返回句柄数组
const copies = page.elements.duplicate(el)

// 重命名（图层面板显示名）
page.elements.rename(el, '标题底框')
```

## 页面模板（共用样式层）

页眉、页脚、背景等跨页共用内容放[页面模板](../reference/template-page)，渲染时在页面元素之下：

```ts
const stationery = studio.template.create({ name: '抬头' })
stationery.page.elements.add({
  type: 'text', x: 10, y: 8, width: 190, height: 10,
  props: { text: '示例公司 · {{ $document.documentName }}', fontSize: 16 },
})
studio.template.apply(stationery, [page])
```

下一课：[动态数据绑定](./data-binding)。
