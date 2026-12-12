# 文本元素

<ApiDoc name="text" kind="element">
  类型标识 <code>text</code>，快捷键 <code>T</code>，默认尺寸 80 × 12 mm。用于标题、字段占位与多行段落，<code>props.text</code> 支持内嵌数据绑定表达式。
</ApiDoc>

## 基本用法

模板中的类型专属配置见下方 `props`。在应用中引入此文件并使用 `studio.document.loadJson(JSON.stringify(template))` 加载。

<<< @/playground/examples/reference/text/template.json

在元素设置的「布局」中选择「换行规则」。自动换行不改写文本内容；保留手动换行。固定高度容纳不下时会裁切，可开启「自动调整高度」。

| `wrapMode` | 设置项 | 行为 |
| --- | --- | --- |
| `overflow`（默认） | 超宽时拆分 | 优先在自然断点换行；连续内容整行也放不下时才拆分，例如长编号。 |
| `normal` | 仅在自然断点换行 | 不强拆长编号；没有可用断点的超宽内容会被裁切。 |
| `character` | 逐字符换行 | 可以在任意两个可见字符之间换行，不拆开组合字符。 |

## 属性参考

<ApiParams
  label="属性"
  :rows="[
    { name: 'text', type: 'string', default: &quot;'文本内容'&quot;, description: '文本内容；支持换行与内嵌绑定表达式' },
    { name: 'wrapMode', type: 'TextWrapMode', default: &quot;'overflow'&quot;, description: '自动换行的断点规则' },
    { name: 'fontFamily', type: 'string', default: &quot;'Microsoft YaHei'&quot;, description: '字体名称；自定义字体需在 rendering.fonts 中声明' },
    { name: 'fontSize', type: 'number', default: '12', description: '字号（单位 pt）' },
    { name: 'fontWeight', type: 'string', default: &quot;'400'&quot;, description: &quot;字重；可选 '300' | '400' | '500' | '600' | '700' | '900'&quot; },
    { name: 'fontStyle', type: 'string', default: &quot;'normal'&quot;, description: &quot;字形；可选 'normal' | 'italic'&quot; },
    { name: 'textAlign', type: 'string', default: &quot;'left'&quot;, description: &quot;水平对齐；可选 'left' | 'center' | 'right' | 'justify'&quot; },
    { name: 'verticalAlign', type: 'string', default: &quot;'top'&quot;, description: &quot;垂直对齐；可选 'top' | 'middle' | 'bottom'&quot; },
    { name: 'color', type: 'string', default: &quot;'#111111'&quot;, description: '文字颜色' },
    { name: 'background', type: 'string', default: &quot;'transparent'&quot;, description: '背景颜色' },
    { name: 'letterSpacing', type: 'number', default: '0', description: '字间距（单位 pt）；水平居中时抵消行尾字距对对齐位置的影响' },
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
- 画布内双击可进入内联编辑（上方按钮可插入绑定变量），失焦或按 `Ctrl+Enter` 保存，按 `Esc` 取消。清空后重新输入或重做删除不会产生额外换行；主动输入或粘贴且未删除的换行会保留。
- 内联编辑区占满文本元素的可用宽度，并随元素缩放；双击聚焦时保持画布位置，元素在视野内被横向裁切时优先在双击处放置光标。超出元素高度的内容可在编辑区内滚动查看；在 Chromium 中，滚动条粗细不随画布缩放。
- 开启 `autoHeight: true` 后，手动拖拽设置的高度会被内容测量结果覆盖。
- `verticalAlign` 按包含行高留白的文本行框对齐；PDF 按字体度量与 `lineHeight` 定位基线，`padding` 单独计算。
