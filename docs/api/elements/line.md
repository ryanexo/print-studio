# 线条元素

<ApiDoc name="line" kind="element">
  类型标识 <code>line</code>，快捷键 <code>L</code>，默认尺寸 80 × 1 mm。用于单据分隔线、签章横线与斜向划线。线条是<strong>点驱动元素</strong>：几何由页面坐标的两端点 <code>node.points</code> 决定，包围盒为派生值，<code>rotation</code> 恒为 <code>0</code>。
</ApiDoc>

## 基本用法

模板中的类型专属配置见下方 `props`。在应用中引入此文件并使用 `studio.document.loadJson(JSON.stringify(template))` 加载。

<<< @/playground/examples/reference/line/template.json

## 属性参考

<ApiParams
  label="属性"
  :rows="[
    { name: 'color', type: 'string', default: &quot;'#333333'&quot;, description: '线条颜色' },
    { name: 'strokeWidth', type: 'number', default: '0.4', description: '线宽（单位 mm，与线条长度无关）' },
    { name: 'dash', type: 'string', default: &quot;'solid'&quot;, description: &quot;虚线样式；可选 'solid' | 'dashed' | 'dotted'&quot; },
  ]"
/>

## 节点特有几何字段

| 字段     | 类型      | 说明                                             |
| -------- | --------- | ------------------------------------------------ |
| `points` | `Point[]` | 两端点页面坐标 `[{ x, y }, { x, y }]`（单位 mm） |

## 注意事项

- 更新线条位置或角度时，需通过 `elements.update(ref, { points: [...] })` 整体提交新的 `points` 数组，包围盒自动重算。
- 创建元素时若省略 `points`，默认取包围盒水平中线两端点；加载文档时若 `points` 缺失或无效，回退元素默认点集。
