# text 文本元素

类型标识 `text`，快捷键 `t`，默认尺寸 80×12 mm。用于标题、字段占位与多行段落，文本内容支持内嵌绑定表达式。

## 基本用法

```ts
page.elements.add({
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
```

## 属性

<ApiTable
  label="属性"
  :defaults="true"
  :rows="[
    { name: 'text', type: 'string', summary: '文本内容', default: &quot;'文本内容'&quot;, description: '支持换行与内嵌绑定表达式' },
    { name: 'fontFamily', type: 'string', summary: '字体', default: &quot;'Microsoft YaHei'&quot;, description: '自定义字体需在 rendering.fonts 配置' },
    { name: 'fontSize', type: 'number', summary: '字号', default: '12', description: 'pt' },
    { name: 'fontWeight', type: 'string', summary: '字重', default: &quot;'400'&quot;, description: &quot;'300' / '400' / '500' / '600' / '700' / '900'&quot; },
    { name: 'fontStyle', type: 'string', summary: '字形', default: &quot;'normal'&quot;, description: &quot;'normal' / 'italic'&quot; },
    { name: 'textAlign', type: 'string', summary: '水平对齐', default: &quot;'left'&quot;, description: &quot;'left' / 'center' / 'right' / 'justify'&quot; },
    { name: 'verticalAlign', type: 'string', summary: '垂直对齐', default: &quot;'top'&quot;, description: &quot;'top' / 'middle' / 'bottom'&quot; },
    { name: 'color', type: 'string', summary: '文字颜色', default: &quot;'#111111'&quot; },
    { name: 'background', type: 'string', summary: '背景色', default: &quot;'transparent'&quot; },
    { name: 'letterSpacing', type: 'number', summary: '字间距', default: '0', description: 'pt' },
    { name: 'lineHeight', type: 'number', summary: '行高倍数', default: '1.4' },
    { name: 'padding', type: 'number', summary: '内边距', default: '0', description: 'mm' },
    { name: 'textDecoration', type: 'string', summary: '文本装饰', default: &quot;'none'&quot;, description: &quot;'none' / 'underline' / 'line-through'&quot; },
    { name: 'autoHeight', type: 'boolean', summary: '内容自适应高度', default: 'false', description: '开启后高度随内容自动重算' },
  ]"
/>

## 数据绑定

绑定表达式写在 `text` 内，渲染时按打印数据求值；取值失败输出空串并产生告警，不中断输出。格式化器与文档变量见 [数据绑定](./data-binding)。

## 注意事项

- 画布内双击可直接内联编辑文本。
- `autoHeight: true` 时高度以内容为准，拖拽设置的高度会被内容重算覆盖。
