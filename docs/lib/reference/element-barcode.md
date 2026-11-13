# barcode 条码元素

类型标识 `barcode`，快捷键 `b`，默认尺寸 50×18 mm。HTML 输出为内联 SVG（矢量），PDF 输出经 Canvas 光栅化为位图。

<ApiTable
  label="属性"
  :defaults="true"
  :rows="[
    { name: 'value', type: 'string', summary: '条码内容', default: &quot;'1234567890'&quot;, description: '支持数据绑定；内容需符合所选码制规则' },
    { name: 'format', type: 'string', summary: '码制', default: &quot;'CODE128'&quot;, description: &quot;CODE128 / CODE39 / EAN13 / EAN8 / UPC / ITF14 / ITF / MSI / pharmacode / codabar&quot; },
    { name: 'displayValue', type: 'boolean', summary: '显示可读文本', default: 'true' },
    { name: 'fontSize', type: 'number', summary: '文本字号', default: '9', description: 'pt' },
    { name: 'margin', type: 'number', summary: '静区（空白边距）', default: '0.5', description: 'mm；扫码识别需要足够静区' },
    { name: 'color', type: 'string', summary: '条色', default: &quot;'#111111'&quot; },
    { name: 'background', type: 'string', summary: '背景色', default: &quot;'#ffffff'&quot; },
  ]"
/>

## 示例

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

## 码制与内容约束

| 码制 | 内容要求 |
| --- | --- |
| CODE128 | 任意 ASCII，最常用 |
| CODE39 | 大写字母、数字与少量符号 |
| EAN13 / EAN8 / UPC | 定长纯数字（12 / 7 / 11 位 + 校验位） |
| ITF14 / ITF | 偶数位数字 |
| pharmacode | 3–131070 的数字 |
| codabar | 数字与 `-$:/.+` 起止符 |

内容不符合码制时渲染失败并产生告警，不会中断整页输出。
