# ellipse 圆形元素

类型标识 `ellipse`，快捷键 `e`，默认尺寸 40×40 mm。宽高相等时为正圆，宽高不等时呈椭圆，常用于徽标底、装饰圆点。

## 基本用法

```ts
// 正圆节点
page.elements.add({
  type: 'ellipse',
  x: 100,
  y: 40,
  width: 30,
  height: 30,
  props: { fill: '#1473e6', stroke: 'transparent' },
})

// 椭圆装饰框
page.elements.add({
  type: 'ellipse',
  x: 10,
  y: 90,
  width: 60,
  height: 30,
  props: { stroke: '#333333', strokeWidth: 0.5, dash: 'dotted' },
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
  ]"
/>
