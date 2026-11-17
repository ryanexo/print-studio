# barcode 条形码元素

类型标识 `barcode`，快捷键 `b`，默认尺寸 50×18 mm。HTML 输出为内联 SVG（矢量），PDF 输出经 Canvas 光栅化为位图。

## 基本用法

```ts
page.elements.add({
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
```

## 属性

<ApiParams
  label="属性"
  :rows="[
    { name: 'value', type: 'string', description: '条形码内容；支持数据绑定；内容需符合所选码制规则', default: &quot;'1234567890'&quot; },
    { name: 'format', type: 'string', description: &quot;码制；CODE128 / CODE39 / EAN13 / EAN8 / UPC / ITF14 / ITF / MSI / pharmacode / codabar&quot;, default: &quot;'CODE128'&quot; },
    { name: 'displayValue', type: 'boolean', description: '显示可读文本', default: 'true' },
    { name: 'fontSize', type: 'number', description: '文本字号；pt', default: '9' },
    { name: 'margin', type: 'number', description: '静区（空白边距）；mm；扫码识别需要足够静区', default: '0.5' },
    { name: 'color', type: 'string', description: '条色', default: &quot;'#111111'&quot; },
    { name: 'background', type: 'string', description: '背景色', default: &quot;'transparent'&quot; },
  ]"
/>

## 码制与内容约束

| 码制               | 内容要求                              |
| ------------------ | ------------------------------------- |
| CODE128            | 任意 ASCII，最常用                    |
| CODE39             | 大写字母、数字与少量符号              |
| EAN13 / EAN8 / UPC | 定长纯数字（12 / 7 / 11 位 + 校验位） |
| ITF14 / ITF        | 偶数位数字                            |
| pharmacode         | 3–131070 的数字                       |
| codabar            | 数字与 `-$:/.+` 起止符                |

`value` 支持数据绑定，渲染时按打印数据重新编码。内容不符合码制时渲染失败，画布与输出端绘制占位提示，不影响页面其余内容。
