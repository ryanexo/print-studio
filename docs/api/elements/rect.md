# 矩形元素

<ApiDoc name="rect" kind="element">
  类型标识 <code>rect</code>，快捷键 <code>R</code>，默认尺寸 60 × 40 mm。用于底色块、分区框、装饰色带与标签边框。
</ApiDoc>

## 基本用法

```ts
import { createDesigner } from '@printstack/print-studio'

const studio = createDesigner({ storage: false })

try {
  studio.document.create()
  const page = studio.page.active

  // 圆角实线底框
  page.elements.add({
    type: 'rect',
    x: 10,
    y: 40,
    width: 80,
    height: 30,
    props: {
      fill: '#f0f7ff',
      stroke: '#164b85',
      strokeWidth: 0.4,
      radius: 2,
    },
  })

  // 透明底虚线分区框
  page.elements.add({
    type: 'rect',
    x: 100,
    y: 40,
    width: 80,
    height: 30,
    props: {
      fill: 'transparent',
      stroke: '#999999',
      dash: 'dashed',
    },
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
    { name: 'radius', type: 'number', default: '0', description: '圆角半径（单位 mm）' },
  ]"
/>

## 注意事项

- 通用字段 `rotation` 与 `opacity` 对矩形生效，可用于旋转色带或半透明蒙层。
- 图层叠放顺序对应 `elements.list` 索引（`0` 在最底层），可通过 `elements.move(ref, index)` 调整。
