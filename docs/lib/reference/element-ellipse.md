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

<ApiParams
  label="属性"
  :rows="[
    { name: 'fill', type: 'string', description: '填充色', default: &quot;'transparent'&quot; },
    { name: 'stroke', type: 'string', description: '描边色', default: &quot;'#333333'&quot; },
    { name: 'strokeWidth', type: 'number', description: '描边宽度；mm', default: '0.4' },
    { name: 'dash', type: 'string', description: &quot;虚线样式；'solid' / 'dashed' / 'dotted'&quot;, default: &quot;'solid'&quot; },
  ]"
/>
