# 钢笔路径元素

<ApiDoc name="pen-path" kind="element">
  类型标识 <code>pen-path</code>，快捷键 <code>P</code>，默认尺寸 40 × 20 mm，最小尺寸 0.1 × 0.1 mm。用于绘制自由三次贝塞尔曲线与闭合不规则矢量图形，HTML 以内联 SVG 渲染，PDF 通过矢量路径直接绘制。
</ApiDoc>

## 基本用法

路径锚点与控制柄定义在局部视口坐标系（`viewWidth × viewHeight`）中，渲染时按元素节点宽高自动缩放映射：

```ts
import {
  createDesigner,
  penPointToPage,
  readPenPath,
} from '@printstack/print-studio'

const studio = createDesigner({ storage: false })

try {
  studio.document.create()
  const page = studio.page.active

  const curve = page.elements.add({
    type: 'pen-path',
    x: 20,
    y: 30,
    width: 40,
    height: 20,
    props: {
      viewWidth: 40,
      viewHeight: 20,
      closed: true,
      fill: '#e8f3ff',
      stroke: '#0052d9',
      strokeWidth: 0.4,
      anchors: [
        {
          point: { x: 0, y: 20 },
          incoming: { x: 0, y: 20 },
          outgoing: { x: 10, y: 0 },
        },
        {
          point: { x: 40, y: 20 },
          incoming: { x: 30, y: 0 },
          outgoing: { x: 40, y: 20 },
        },
        {
          point: { x: 20, y: 12 },
          incoming: { x: 20, y: 12 },
          outgoing: { x: 20, y: 12 },
        },
      ],
    },
  })

  if (curve.data) {
    const parsed = readPenPath(curve.data.props)
    const firstPoint = parsed.anchors[0]?.point
    if (firstPoint) {
      const pageCoord = penPointToPage(curve.data, firstPoint)
      console.log('首个锚点的页面坐标（mm）：', pageCoord)
    }
  }
} finally {
  studio.dispose()
}
```

## 属性参考

<ApiParams
  label="属性"
  :rows="[
    { name: 'anchors', type: 'PenAnchor[]', default: '[]', description: '贝塞尔锚点序列；每项包含 { point, incoming, outgoing }（局部视口坐标）' },
    { name: 'closed', type: 'boolean', default: 'false', description: '是否闭合路径；为 true 时首尾相连并允许应用 fill 填充色' },
    { name: 'fill', type: 'string', default: &quot;'none'&quot;, description: '闭合路径填充色；仅在 closed 为 true 时生效' },
    { name: 'stroke', type: 'string', default: &quot;'#333333'&quot;, description: '路径描边颜色' },
    { name: 'strokeWidth', type: 'number', default: '0.4', description: '描边线宽（单位 mm，最小 0.1）' },
    { name: 'viewWidth', type: 'number', default: '1', description: '路径局部视口宽度（必须为正数，非法值回退为 1）' },
    { name: 'viewHeight', type: 'number', default: '1', description: '路径局部视口高度（必须为正数，非法值回退为 1）' },
  ]"
/>

## 路径锚点类型与几何工具

```ts
interface PenAnchor {
  /** 锚点位置（路径局部视口坐标） */
  point: { x: number; y: number }
  /** 进入该锚点的控制柄位置 */
  incoming: { x: number; y: number }
  /** 离开该锚点的控制柄位置 */
  outgoing: { x: number; y: number }
}

interface PenPath {
  anchors: PenAnchor[]
  closed: boolean
  viewWidth: number
  viewHeight: number
}
```

- `readPenPath(props)`（`@printstack/print-studio`）：过滤非法锚点、校验 `viewWidth` / `viewHeight` 并返回归一化后的 `PenPath`。
- `penPointToPage(node, point)`（`@printstack/print-studio`）：结合元素位置、尺寸与 `rotation` 将局部坐标换算为页面毫米坐标。

## 注意事项

- 钢笔路径启用了 `useLayoutBoundsForSelection` 与精确曲线包围盒计算（`getLayoutBounds`）：画布选择框、循环区块与跟随块均按实际曲线与描边边界计算，不包含控制手柄。
- 修改锚点数组时需通过 `elements.updateProps(ref, { anchors: newAnchors })` 整体提交新数组。
- 当 `anchors` 为空或同时无可见填充与描边时，PDF 绘制自动跳过。
