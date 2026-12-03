# 文本元素

<ApiDoc name="text" kind="element">
  类型标识 <code>text</code>，快捷键 <code>T</code>，默认尺寸 80 × 12 mm。用于标题、字段占位与多行段落，<code>props.text</code> 支持内嵌数据绑定表达式。
</ApiDoc>

## 基本用法

```ts
import { createDesigner } from '@printstack/print-studio'

const studio = createDesigner({ storage: false })

try {
  studio.document.create()
  studio.page.active.elements.add({
    type: 'text',
    x: 20,
    y: 30,
    width: 170,
    height: 14,
    props: {
      text: '客户：{{ order.customer }}\n金额：{{ order.amount | currency:¥:2 }}',
      fontSize: 12,
      fontWeight: '700',
      lineHeight: 1.4,
      autoHeight: true,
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
    { name: 'text', type: 'string', default: &quot;'文本内容'&quot;, description: '文本内容；支持换行与内嵌绑定表达式' },
    { name: 'fontFamily', type: 'string', default: &quot;'Microsoft YaHei'&quot;, description: '字体名称；自定义字体需在 rendering.fonts 中声明' },
    { name: 'fontSize', type: 'number', default: '12', description: '字号（单位 pt）' },
    { name: 'fontWeight', type: 'string', default: &quot;'400'&quot;, description: &quot;字重；可选 '300' | '400' | '500' | '600' | '700' | '900'&quot; },
    { name: 'fontStyle', type: 'string', default: &quot;'normal'&quot;, description: &quot;字形；可选 'normal' | 'italic'&quot; },
    { name: 'textAlign', type: 'string', default: &quot;'left'&quot;, description: &quot;水平对齐；可选 'left' | 'center' | 'right' | 'justify'&quot; },
    { name: 'verticalAlign', type: 'string', default: &quot;'top'&quot;, description: &quot;垂直对齐；可选 'top' | 'middle' | 'bottom'&quot; },
    { name: 'color', type: 'string', default: &quot;'#111111'&quot;, description: '文字颜色' },
    { name: 'background', type: 'string', default: &quot;'transparent'&quot;, description: '背景颜色' },
    { name: 'letterSpacing', type: 'number', default: '0', description: '字间距（单位 pt）' },
    { name: 'lineHeight', type: 'number', default: '1.4', description: '行高倍数' },
    { name: 'padding', type: 'number', default: '0', description: '内边距（单位 mm）' },
    { name: 'textDecoration', type: 'string', default: &quot;'none'&quot;, description: &quot;文本装饰；可选 'none' | 'underline' | 'line-through'&quot; },
    { name: 'autoHeight', type: 'boolean', default: 'false', description: '内容自适应高度；开启后高度随文本行数自动重算' },
  ]"
/>

## 数据绑定行为

- 绑定表达式写在 `props.text` 中，详见 [数据与布局 API](../data-and-layout#两种绑定形态)。
- 取值失败时输出空字符串并记录告警，不中断渲染。
- 数字（如 `0`）与布尔值（如 `false`）按普通文本显示；HTML 标记会做转义，作为纯文本渲染。

## 注意事项

- 旧模板需将 `props.content.value` 迁移到 `props.text`；当前不再读取 `props.content`，不支持富文本与长文本自动跨页拆分。
- 画布内双击可进入内联编辑（上方按钮可插入绑定变量），失焦或按 `Ctrl+Enter` 保存，按 `Esc` 取消。
- 开启 `autoHeight: true` 后，手动拖拽设置的高度会被内容测量结果覆盖。
- `verticalAlign` 按包含行高留白的文本行框对齐；PDF 按字体度量与 `lineHeight` 定位基线，`padding` 单独计算。
