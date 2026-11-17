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
    content: {
      format: 'plain',
      value:
        '客户：{{ order.customer }}\n金额：{{ order.amount | currency:¥:2 }}',
    },
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 1.4,
    autoHeight: true,
  },
})
```

## 属性

<ApiParams
  label="属性"
  :rows="[
    { name: 'content', type: 'TextContent', description: '统一文本内容，format 为 plain 或 rich；value 始终保存字符串，rich 时作为 HTML 解析', default: &quot;{ format: 'plain', value: '文本内容' }&quot; },
    { name: 'fontFamily', type: 'string', description: '字体；自定义字体需在 rendering.fonts 配置', default: &quot;'Microsoft YaHei'&quot; },
    { name: 'fontSize', type: 'number', description: '字号；pt', default: '12' },
    { name: 'fontWeight', type: 'string', description: &quot;字重；'300' / '400' / '500' / '600' / '700' / '900'&quot;, default: &quot;'400'&quot; },
    { name: 'fontStyle', type: 'string', description: &quot;字形；'normal' / 'italic'&quot;, default: &quot;'normal'&quot; },
    { name: 'textAlign', type: 'string', description: &quot;水平对齐；'left' / 'center' / 'right' / 'justify'&quot;, default: &quot;'left'&quot; },
    { name: 'verticalAlign', type: 'string', description: &quot;垂直对齐；'top' / 'middle' / 'bottom'&quot;, default: &quot;'top'&quot; },
    { name: 'color', type: 'string', description: '文字颜色', default: &quot;'#111111'&quot; },
    { name: 'background', type: 'string', description: '背景色', default: &quot;'transparent'&quot; },
    { name: 'letterSpacing', type: 'number', description: '字间距；pt', default: '0' },
    { name: 'lineHeight', type: 'number', description: '行高倍数', default: '1.4' },
    { name: 'padding', type: 'number', description: '内边距；mm', default: '0' },
    { name: 'textDecoration', type: 'string', description: &quot;文本装饰；'none' / 'underline' / 'line-through'&quot;, default: &quot;'none'&quot; },
    { name: 'paginate', type: 'boolean', description: '按页面内容区高度自动分页', default: 'false' },
    { name: 'autoHeight', type: 'boolean', description: '内容自适应高度；开启后高度随内容自动重算', default: 'false' },
  ]"
/>

## 数据绑定

绑定表达式写在 `content.value` 的内容字符串内（富文本为 HTML 源码），渲染时按打印数据求值；取值失败输出空串并产生告警，不中断输出。格式化器与文档变量见 [数据绑定](./data-binding)。

## 注意事项

- 旧模板的 `props.text` 需迁移为 `props.content: { format: 'plain', value: 原文本 }`；当前模型不再读取 `props.text`。
- 纯文本支持画布内双击编辑。内容输入框可粘贴 HTML 代码；勾选「富文本」后解析 HTML，关闭后原样显示代码字符串。切换只改变标识，不转换或删除内容；不提供富文本可视化编辑器。
- `autoHeight: true` 时高度以内容为准，拖拽设置的高度会被内容重算覆盖。
- 富文本普通画布预览与自动高度只测整体内容尺寸；分页片段保留精确行布局。
- 未开启自动高度或分页时，富文本以设计定界框为容器，扣除 `padding` 后换行并应用水平、垂直对齐，超出定界框的内容裁剪。透明背景保留底层页面和元素颜色。

## 富文本与分页

```ts
page.elements.add({
  type: 'text',
  width: 160,
  props: {
    content: {
      format: 'rich',
      value:
        '<p><strong>客户：</strong><span style="color:#2255aa">{{ order.customer }}</span></p>',
    },
    paginate: true,
  },
})
```

`paginate` 默认为 `false`；开启后按页面剩余高度切分完整行，续页从内容区顶部开始，保留元素宽度、列表编号和行内样式。每页都计入内边距。单张图片独占行无法放入续页时等比缩小；其他超高行（含图片与文字混排行）产生元素级告警。输出副本通过 `fragment: { start, end, imageScales? }` 保存行范围（左闭右开）和按原行索引记录的图片缩放比例；模板内容不变。

HTML 支持段落、标题、列表、换行、链接、图片、粗体、斜体、上下标、下划线、删除线。文本元素保留 `RICH_TEXT_STYLE_ALLOWLIST` 中所有样式属性，包括字体、颜色、装饰、对齐、缩进、行高、字距、空白、换行、margin、padding、边框、圆角、宽高及最小/最大尺寸约束，按浏览器 CSS 语义应用于原有嵌套结构；不在白名单中的属性和不安全值会被过滤。图片支持稳定占位、`object-fit`、`object-position`、慢网络和错误降级，详见[文本内容内核](./types#文本内容内核)。设计预览、HTML 与 PDF 复用同一份安全 HTML；自动高度和分页按浏览器实际行盒测量。PDF 默认以 300 DPI PNG 绘制，保留透明通道，文字无法选取；HTTP(S) 链接保留可点击区域。

自动分页文本暂不接受 `$document` 文档变量（页码、总页数等最终求值会改变行范围）；此组合产生元素级告警并跳过输出。页码等应放入独立文本元素或页面模板。作为跟随块成员时沿用跟随块的整块放置规则，不将成员继续拆页。
