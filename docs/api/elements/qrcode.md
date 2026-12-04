# 二维码元素

<ApiDoc name="qrcode" kind="element">
  类型标识 <code>qrcode</code>，快捷键 <code>Q</code>，默认尺寸 24 × 24 mm（锁定 1:1 正方形宽高比）。用于业务链接、运单号、核销码与溯源码。
</ApiDoc>

## 基本用法

模板中的类型专属配置见下方 `props`。在应用中引入此文件并使用 `studio.document.loadJson(JSON.stringify(template))` 加载。

<<< @/playground/examples/reference/qrcode/template.json

## 属性参考

<ApiParams
  label="属性"
  :rows="[
    { name: 'value', type: 'string', default: &quot;'https://example.com'&quot;, description: '二维码内容；支持数据绑定，内容越长点阵越密' },
    { name: 'level', type: 'string', default: &quot;'M'&quot;, description: &quot;容错等级；'L' | 'M' | 'Q' | 'H'，H 约支持 30% 遮挡恢复&quot; },
    { name: 'version', type: 'number', default: '0', description: '二维码版本号；0 表示按内容长度自动选择' },
    { name: 'margin', type: 'number', default: '4', description: '静区留白（码元数，范围 0–6）' },
    { name: 'logo', type: 'string', default: &quot;''&quot;, description: '中心 Logo 的 dataURL；启用时建议将 level 设为 H' },
    { name: 'logoSize', type: 'number', default: '20', description: 'Logo 尺寸占比（%，范围 10–30）' },
    { name: 'color', type: 'string', default: &quot;'#111111'&quot;, description: '码点颜色' },
    { name: 'background', type: 'string', default: &quot;'#ffffff'&quot;, description: '背景颜色' },
    { name: 'borderColor', type: 'string', default: &quot;'transparent'&quot;, description: '外框颜色' },
    { name: 'borderWidth', type: 'number', default: '0', description: '外框线宽（单位 mm，0 表示无外框）' },
  ]"
/>

## 注意事项

- HTML 与 PDF 使用同一编码矩阵：HTML 输出 PNG，PDF 以矢量绘制码图，Logo 图片仍以位图嵌入。
- 新建元素默认留出 4 个码元的静区，已有模板中显式设置的 `margin` 保持不变。打印时保持二维码四周留白无图文遮挡，并用目标设备按实际尺寸验证扫码。
- 叠加中心 `logo` 时务必配合 `level: 'H'`，并避免 `logoSize` 超过 `30`。
