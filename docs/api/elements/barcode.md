# 条形码元素

<ApiDoc name="barcode" kind="element">
  类型标识 <code>barcode</code>，快捷键 <code>B</code>，默认尺寸 50 × 18 mm。HTML 输出为内联 SVG，PDF 输出为矢量条纹和原生码值文本。
</ApiDoc>

## 基本用法

模板中的类型专属配置见下方 `props`。在应用中引入此文件并使用 `studio.document.loadJson(JSON.stringify(template))` 加载。

<<< @/playground/examples/reference/barcode/template.json

## 属性参考

<ApiParams
  label="属性"
  :rows="[
    { name: 'value', type: 'string', default: &quot;'1234567890'&quot;, description: '条码内容；支持数据绑定，须符合所选码制规则' },
    { name: 'format', type: 'string', default: &quot;'CODE128'&quot;, description: '条码制式；CODE128 / CODE39 / EAN13 / EAN8 / UPC / ITF14 / ITF / MSI / pharmacode / codabar' },
    { name: 'displayValue', type: 'boolean', default: 'true', description: '是否在条码下方显示人类可读文本' },
    { name: 'fontSize', type: 'number', default: '9', description: '可读文本字号上限（单位 pt）；空间不足时自动缩小，至少将去除上下留白后高度的三分之二留给条纹' },
    { name: 'margin', type: 'number', default: '0.5', description: '最小留白（单位 mm）；左右同时保留码制所需的静默区' },
    { name: 'color', type: 'string', default: &quot;'#111111'&quot;, description: '条纹颜色' },
    { name: 'background', type: 'string', default: &quot;'transparent'&quot;, description: '背景颜色' },
  ]"
/>

## 码制与内容格式约束

| 码制 | 内容要求 |
| --- | --- |
| `CODE128` | 任意 ASCII 字符（最常用） |
| `CODE39` | 大写英文字母、数字及少量符号 |
| `EAN13` / `EAN8` / `UPC` | 分别输入 12 / 7 / 11 位数字，自动补校验位；也可输入带正确校验位的完整码值 |
| `ITF14` | 13 位数字自动补校验位，或 14 位含正确校验位的数字 |
| `ITF` | 偶数位纯数字 |
| `MSI` | 纯数字 |
| `pharmacode` | `3–131070` 区间整数 |
| `codabar` | 数字与 `-$:/.+`，可在首尾指定 `A` 至 `D` 作为起止符 |

## 注意事项

- 当绑定求值后的 `value` 不符合当前 `format` 规范时，画布与输出端绘制错误占位提示，不会中断同页其他元素输出。
- 元素宽度包含左右静默区。以最窄码元宽度为 X，`EAN13` 左右分别保留至少 11X、7X，`EAN8` 两侧各 7X，`UPC` 各 9X，其他码制各 10X。高度和码下文字不改变码元宽度。
- 属性面板提示静态码值的尺寸风险，绑定表达式在求值后检查；打印预览及 HTML、PDF 输出通过 `warnings` 提示实际码值的风险，不阻止绘制。留白占满整个宽度或高度时，压缩该方向的用户留白并提示。
- 小标签上的 `CODE128` 以 203 dpi 为参考，在可用宽度内微调码元宽度与起始位置，码元宽度低于 0.25 mm 时提示建议宽度。空间有限时，缩短码值有助于增加码元宽度；关闭码下文字只增加条高。
- 低分辨率屏幕会对部分条形码按像素对齐，条纹占宽可能与打印不同。请按实际尺寸打印并用目标设备扫码确认。
