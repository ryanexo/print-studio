# 圆形与椭圆元素

<ApiDoc name="ellipse" kind="element">
  类型标识 <code>ellipse</code>，快捷键 <code>E</code>，默认尺寸 40 × 40 mm。宽高相等时呈现正圆，宽高不等时呈现椭圆，常用于徽标底、印章外框与装饰圆点。
</ApiDoc>

## 基本用法

```ts
import { createDesigner } from '@printstack/print-studio'

const studio = createDesigner({ storage: false })

try {
  studio.document.create()
  const page = studio.page.active

  // 正圆徽标底
  page.elements.add({
    type: 'ellipse',
    x: 100,
    y: 40,
    width: 30,
    height: 30,
    props: { fill: '#1473e6', stroke: 'transparent' },
  })

  // 椭圆点线装饰框
  page.elements.add({
    type: 'ellipse',
    x: 10,
    y: 90,
    width: 60,
    height: 30,
    props: { stroke: '#333333', strokeWidth: 0.5, dash: 'dotted' },
  })
} finally {
  studio.dispose()
}
```

## 属性参考

<ApiParams
  label="属性"
  :rows="[
    { name: 'fill', type: 'string', default: &quot;'transparent'&quot;, description: '填充色' },
    { name: 'stroke', type: 'string', default: &quot;'#333333'&quot;, description: '描边色' },
    { name: 'strokeWidth', type: 'number', default: '0.4', description: '描边宽度（单位 mm）' },
    { name: 'dash', type: 'string', default: &quot;'solid'&quot;, description: &quot;虚线样式；可选 'solid' | 'dashed' | 'dotted'&quot; },
  ]"
/>
