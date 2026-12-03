# 二维码元素

<ApiDoc name="qrcode" kind="element">
  类型标识 <code>qrcode</code>，快捷键 <code>Q</code>，默认尺寸 24 × 24 mm（锁定 1:1 正方形宽高比）。用于业务链接、运单号、核销码与溯源码。
</ApiDoc>

## 基本用法

```ts
import { createDesigner } from '@printstack/print-studio'

const studio = createDesigner({ storage: false })

try {
  studio.document.create()
  studio.page.active.elements.add({
    type: 'qrcode',
    x: 145,
    y: 96,
    width: 30,
    height: 30,
    props: {
      value: 'https://example.com/order/{{ order.number }}',
      level: 'H',
      margin: 1,
      borderColor: '#d9d9d9',
      borderWidth: 0.2,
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
    { name: 'value', type: 'string', default: &quot;'https://example.com'&quot;, description: '二维码内容；支持数据绑定，内容越长点阵越密' },
    { name: 'level', type: 'string', default: &quot;'M'&quot;, description: &quot;容错等级；'L' | 'M' | 'Q' | 'H'，H 约支持 30% 遮挡恢复&quot; },
    { name: 'version', type: 'number', default: '0', description: '二维码版本号；0 表示按内容长度自动选择' },
    { name: 'margin', type: 'number', default: '1', description: '静区边距（单位：模块数）' },
    { name: 'logo', type: 'string', default: &quot;''&quot;, description: '中心 Logo 的 dataURL；启用时建议将 level 设为 H' },
    { name: 'logoSize', type: 'number', default: '20', description: 'Logo 尺寸占比（%，范围 10–30）' },
    { name: 'color', type: 'string', default: &quot;'#111111'&quot;, description: '码点颜色' },
    { name: 'background', type: 'string', default: &quot;'#ffffff'&quot;, description: '背景颜色' },
    { name: 'borderColor', type: 'string', default: &quot;'transparent'&quot;, description: '外框颜色' },
    { name: 'borderWidth', type: 'number', default: '0', description: '外框线宽（单位 mm，0 表示无外框）' },
  ]"
/>

## 注意事项

- HTML 与 PDF 均通过同一 Canvas 渲染管线生成，双端视觉完全一致。
- 实际热敏或激光打印场景建议二维码尺寸不小于 **15 mm**，并保留至少 1 个模块的 `margin` 静区，确保手机与扫码枪稳定识别。
- 叠加中心 `logo` 时务必配合 `level: 'H'`，并避免 `logoSize` 超过 `30`。
