# rect 矩形元素

类型标识 `rect`，快捷键 `r`，默认尺寸 60×40 mm。用于底色块、分区框与标签边框。

## 基本用法

```ts
page.elements.add({
  type: 'rect',
  x: 10,
  y: 40,
  width: 80,
  height: 30,
  props: { fill: '#f0f7ff', stroke: '#164b85', strokeWidth: 0.4, radius: 2 },
})

// 透明底 + 虚线框（分区线效果）
page.elements.add({
  type: 'rect',
  x: 100,
  y: 40,
  width: 80,
  height: 30,
  props: { fill: 'transparent', stroke: '#999999', dash: 'dashed' },
})
```

## 属性

<ApiTable
  label="属性"
  :defaults="true"
  :rows="[
    { name: 'fill', type: 'string', summary: '填充色', default: &quot;'transparent'&quot; },
    { name: 'stroke', type: 'string', summary: '描边色', default: &quot;'#333333'&quot; },
    { name: 'strokeWidth', type: 'number', summary: '描边宽度', default: '0.4', description: 'mm' },
    { name: 'dash', type: 'string', summary: '虚线样式', default: &quot;'solid'&quot;, description: &quot;'solid' / 'dashed' / 'dotted'&quot; },
    { name: 'radius', type: 'number', summary: '圆角半径', default: '0', description: 'mm；圆形元素无此属性' },
  ]"
/>

## 注意事项

- 元素通用字段 `rotation / opacity` 对矩形生效：可做旋转色带、半透明蒙层。
- 叠放顺序即数组顺序（索引 0 在最底层），可用 `elements.move(ref, index)` 调整。
