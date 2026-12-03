# 条形码元素

<ApiDoc name="barcode" kind="element">
  类型标识 <code>barcode</code>，快捷键 <code>B</code>，默认尺寸 50 × 18 mm。HTML 输出为矢量内联 SVG，PDF 输出经 Canvas 光栅化为位图。
</ApiDoc>

## 基本用法

```ts
import { createDesigner } from '@printstack/print-studio'

const studio = createDesigner({ storage: false })

try {
  studio.document.create()
  studio.page.active.elements.add({
    type: 'barcode',
    x: 60,
    y: 100,
    width: 70,
    height: 20,
    props: {
      value: '{{ order.number }}',
      format: 'CODE128',
      displayValue: true,
      fontSize: 9,
      margin: 0.5,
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
    { name: 'value', type: 'string', default: &quot;'1234567890'&quot;, description: '条码内容；支持数据绑定，须符合所选码制规则' },
    { name: 'format', type: 'string', default: &quot;'CODE128'&quot;, description: '条码制式；CODE128 / CODE39 / EAN13 / EAN8 / UPC / ITF14 / ITF / MSI / pharmacode / codabar' },
    { name: 'displayValue', type: 'boolean', default: 'true', description: '是否在条码下方显示人类可读文本' },
    { name: 'fontSize', type: 'number', default: '9', description: '可读文本字号（单位 pt）' },
    { name: 'margin', type: 'number', default: '0.5', description: '静区空白边距（单位 mm）；扫码识读需保留足够静区' },
    { name: 'color', type: 'string', default: &quot;'#111111'&quot;, description: '条纹颜色' },
    { name: 'background', type: 'string', default: &quot;'transparent'&quot;, description: '背景颜色' },
  ]"
/>

## 码制与内容格式约束

| 码制                     | 内容要求                                  |
| ------------------------ | ----------------------------------------- |
| `CODE128`                | 任意 ASCII 字符（最常用）                 |
| `CODE39`                 | 大写英文字母、数字及少量符号              |
| `EAN13` / `EAN8` / `UPC` | 定长纯数字（12 / 7 / 11 位主体 + 校验位） |
| `ITF14` / `ITF`          | 偶数位纯数字                              |
| `pharmacode`             | `3–131070` 区间整数                       |
| `codabar`                | 数字与起止符 `-$:/.+`                     |

## 注意事项

- 当绑定求值后的 `value` 不符合当前 `format` 规范时，画布与输出端绘制错误占位提示，不会中断同页其他元素输出。
- 远距离扫码枪（如仓库货架标签）建议适当加大条形码高度与 `margin` 静区。
