# qrcode 二维码元素

类型标识 `qrcode`，快捷键 `q`，默认尺寸 24×24 mm（锁定 1:1 宽高比）。用于链接、单据号与溯源码。

## 基本用法

```ts
page.elements.add({
  type: 'qrcode',
  x: 145,
  y: 96,
  width: 30,
  height: 30,
  props: {
    value: 'https://example.com/order/{{ order.number }}',
    level: 'H',
    margin: 1,
    borderWidth: 0.2,
  },
})
```

## 属性

<ApiTable
  label="属性"
  :defaults="true"
  :rows="[
    { name: 'value', type: 'string', summary: '二维码内容', default: &quot;'https://example.com'&quot;, description: '支持数据绑定；内容越长模块越密' },
    { name: 'level', type: 'string', summary: '容错等级', default: &quot;'M'&quot;, description: &quot;'L' / 'M' / 'Q' / 'H'，H 容错能力最高（约 30%）&quot; },
    { name: 'version', type: 'number', summary: '指定版本', default: '0', description: '0 = 自动按内容选择；版本越高可容纳内容越多' },
    { name: 'margin', type: 'number', summary: '静区边距', default: '1', description: '模块数' },
    { name: 'logo', type: 'string', summary: '中心 Logo', default: &quot;''&quot;, description: 'dataURL；建议配合 level: H' },
    { name: 'logoSize', type: 'number', summary: 'Logo 尺寸占比', default: '20', description: '%，10–30' },
    { name: 'color', type: 'string', summary: '码点颜色', default: &quot;'#111111'&quot; },
    { name: 'background', type: 'string', summary: '背景色', default: &quot;'#ffffff'&quot; },
    { name: 'borderColor', type: 'string', summary: '外框颜色', default: &quot;'transparent'&quot; },
    { name: 'borderWidth', type: 'number', summary: '外框宽度', default: '0', description: 'mm，0 = 无框' },
  ]"
/>

## 注意事项

- HTML 与 PDF 两端使用同一 Canvas 渲染，观感一致。
- 内容超长会提高版本（密度）；过小的元素尺寸会降低扫码率，打印场景建议码图不小于 15 mm。
- 加 Logo 时建议使用 `level: 'H'` 并保留足够静区，保证可识别。
