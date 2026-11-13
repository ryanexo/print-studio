# line 线条元素

类型标识 `line`，快捷键 `l`，默认尺寸 80×1 mm。用于表格分隔线、签章栏与票据装饰线。

线条是**点驱动元素**：几何真身在 `node.points`（页面坐标 mm 的两端点），`x/y/width/height` 是包围盒的派生值，`rotation` 恒为 0。线条宽度即长度（包围盒宽），与旋转解耦。

<ApiTable
  label="属性"
  :defaults="true"
  :rows="[
    { name: 'color', type: 'string', summary: '线色', default: &quot;'#333333'&quot; },
    { name: 'strokeWidth', type: 'number', summary: '线宽', default: '0.4', description: 'mm；与长度无关' },
    { name: 'dash', type: 'string', summary: '虚线样式', default: &quot;'solid'&quot;, description: &quot;'solid' / 'dashed' / 'dotted'&quot; },
  ]"
/>

## ElementOptions 特有字段

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `points` | `Point[]` | 必传两端点：`[{ x, y }, { x, y }]`，页面坐标 mm |

## 示例

```ts
// 水平分隔线
page.elements.add({
  type: 'line',
  x: 10,
  y: 80,
  width: 190,
  height: 0,
  points: [
    { x: 10, y: 80 },
    { x: 200, y: 80 },
  ],
  props: { color: '#333333', strokeWidth: 0.4, dash: 'dashed' },
})

// 任意方向斜线
page.elements.add({
  type: 'line',
  x: 20,
  y: 20,
  width: 60,
  height: 40,
  points: [
    { x: 20, y: 60 },
    { x: 80, y: 20 },
  ],
  props: { color: '#d54941', strokeWidth: 0.6 },
})
```

## 注意事项

- 更新线条几何时提交新的 `points` 数组（整体替换），派生包围盒自动重算。
- 端点网格吸附在画布交互中生效；纯代码创建时自行保证坐标精度（`round` 到 2 位小数可消除浮点残差）。
