# 插件开发实战：钢笔插件

钢笔插件（`src/plugins/pen/`，id `print-studio:pen-tool`）在页面上绘制可编辑的贝塞尔路径：单击添加锚点、按住拖动拉出控制柄、点击起点闭合，完成后生成 `pen-path` 元素，选中后可再次进入锚点编辑，路径参与 HTML 与 PDF 输出。

插件契约（清单、权限、`PluginContext` 能力表）见[插件与扩展](/reference/plugins)。

## 目录结构

| 文件 | 职责 |
| --- | --- |
| `geometry.ts` | 路径数据模型（`PenAnchor`）、SVG path 生成、包围盒定界（`createPenPatch`） |
| `element.ts` | `pen-path` 元素定义：属性面板、`toHtml`、`toPdf` |
| `editing-geometry.ts` | 页面坐标 ↔ 路径归一化坐标的双向换算、锚点编辑补丁 |
| `locale.ts` + `locales/zh-CN.json` | 插件语言包与文案访问 |
| `resources.ts` | 无上下文时的纯数据资源（元素定义 + 语言包） |
| `pen-plugin.ts` | 插件入口：清单、装配、预设 |
| `pen-overlay.vue` | 覆盖层调度：把绘制 / 编辑表面投递到每个页面 |
| `pen-surface.vue` | 绘制交互：锚点采集、控制柄拖拽、快捷键 |
| `pen-edit-surface.vue` | 锚点编辑交互：拖动锚点与控制柄 |
| `pen-preview.vue` | 画布预览组件 |
| `__tests__/pen.e2e.ts` | 端到端验收 |

## 设计过程中的问题与取舍

### 问题 1：控制柄可以落在包围盒外

- **原因**：包围盒若只取锚点极值，拖出的曲线会被裁剪。
- **方案**：`createPenPatch`（`geometry.ts`）对每段贝塞尔按 x / y 轴求三次曲线内部极值（`cubicExtrema`），把极值点并入定界集合，再加 `0.5mm` padding。

### 问题 2：缩放 / 旋转后锚点如何保持页面位置

- **原因**：锚点存的是归一化视图坐标（`0..viewWidth`），不是页面坐标。
- **方案**：页面位置由 `penPointToPage` 结合节点 `x / y / width / height / rotation` 现场换算；编辑结束后 `createPenEditPatch` 重新定界时保持已有缩放和旋转，未拖动的锚点在页面上保持原位。
- **取舍**：这是点驱动包围盒模型做不到的，也是不采用 `pointBased` 的核心原因。

### 问题 3：画布内置交互抢占指针

- **方案**：覆盖层的 z-index 高于画布选中手柄层（`--z-index-canvas-selection-handle`），工具激活时整层接管。
- **让位细节**：
  - 平移画布（`canvas.panning`）时覆盖层 `pointer-events: none`，把拖拽还给画布。
  - 平移中或工具切走时取消进行中的绘制（`watch(activeTool)` / `watch(panning)`）。

### 问题 4：页面 DOM 的获取与同步

- **获取**：`ctx.canvas.surface(pageId, root)` 返回页面表面元素。
- **同步**：`pen-overlay.vue` 用一个隐藏 marker 定位设计器外壳（`closest('[data-designer-shell]')`），`MutationObserver` 观察子树变化，页面数量变化时重新同步 Teleport 目标列表。

### 问题 5：元素定义与 Vue 组件的分离

- **约束**：内置元素定义不导入 Vue 组件，保证解析器可脱离设计器使用。
- **方案**：
  - `previewComponent: markRaw(PenPreview)` 放在插件 `setup` 里，与 `createPenElement()` 合并后再 `ctx.canvas.registerElement(…, { replace: true })`。
  - `resources.ts` 登记不带组件的纯定义，供文档反序列化前使用（`plugin-bootstrap.ts` 的 `preparePluginRegistries`）。
- **注意**：`replace: true` 表示内置已注册同名类型时先注销再覆盖，卸载时自动恢复原定义。

### 问题 6：拖拽中途出错或元素被删

- **错误回滚**：所有指针回调经 `safelyRun` 包裹，异常时 `finish(false)` → `edit.cancel()` 回滚，并汇入 `ctx.errors.capture`。
- **元素失效**：`edit.update(...)` 返回 `false`（元素被删、锁定）时立即终止拖动。
- **卸载兜底**：`onBeforeUnmount` 里 `finish(false)` 并释放命令。

### 问题 7：作用域命令的 id 冲突

- **要求**：进行中的绘制/编辑要能被快捷键和右键触发，但命令 id 不能全局冲突。
- **方案**：

| 组件 | 命令 id | 注册方式 |
| --- | --- | --- |
| `pen-surface.vue`（每页一组） | `pen.<pageId>.finish / .cancel / .removeAnchor` | `ctx.commands.registerScoped` |
| `pen-edit-surface.vue`（每元素一组） | `pen.edit.<nodeId>.finish / .cancel` | `ctx.commands.registerScoped` |

- **配套**：快捷键经共享的 `useKeyboardShortcuts` 声明（Enter / Escape / Backspace），不在组件里硬编码 keydown 分支；组件卸载时统一释放命令。

## 实现分解

以下代码均摘自 `src/plugins/pen/`，可对照阅读。

### 插件入口（`pen-plugin.ts`）

```ts
import { markRaw } from 'vue'

import type { DesignerPlugin, PluginDefinition } from '@/designer/plugins/types'

import { createPenElement } from './element'
import { penLocale } from './locale'
import PenOverlay from './pen-overlay.vue'
import PenPreview from './pen-preview.vue'

export const penToolPlugin: PluginDefinition = {
  manifest: {
    apiVersion: '1.0',
    id: 'print-studio:pen-tool',
    permissions: ['canvas', 'commands', 'document:write', 'locales', 'panels'],
    version: '1.0.0',
  },
  setup(context) {
    context.locales.register(penLocale)
    const releaseElement = context.canvas.registerElement(
      {
        ...createPenElement(),
        previewComponent: markRaw(PenPreview),
      },
      { replace: true },
    )
    context.slots.add('designer.shell.after', 'pen.overlay', {
      component: markRaw(PenOverlay),
      props: { context },
    })
    return releaseElement
  },
}

/** 默认装配遵循宿主已有的 UI 插件作用域，单独安装的实例保留所有权。 */
export const penToolPreset: DesignerPlugin = {
  name: 'builtin:pen-tool',
  setup(context) {
    if (context.plugins.has(penToolPlugin.manifest.id)) {
      return
    }
    context.plugins.use(penToolPlugin)
    return () => {
      context.plugins.dispose(penToolPlugin.manifest.id)
    }
  },
}
```

权限与能力的对应关系：

| 权限             | 对应能力                            |
| ---------------- | ----------------------------------- |
| `canvas`         | 注册元素、读取工具状态与页面表面    |
| `commands`       | 作用域命令                          |
| `document:write` | `canvas.add` / `beginEdit` 内部需要 |
| `locales`        | 语言包                              |
| `panels`         | slot 投稿                           |

### 路径数据模型与几何（`geometry.ts`）

数据模型：每个锚点由节点坐标与两侧控制柄组成，路径附带一份归一化视图尺寸。

```ts
export interface PenAnchor {
  incoming: Point
  outgoing: Point
  point: Point
}

export interface PenPath {
  anchors: PenAnchor[]
  closed: boolean
  viewHeight: number
  viewWidth: number
}

export function createAnchor(point: Point): PenAnchor {
  return { incoming: { ...point }, outgoing: { ...point }, point: { ...point } }
}
```

SVG path 生成：闭合路径末段回到首锚点并追加 `Z`。

```ts
export function penPathData(anchors: PenAnchor[], closed = false): string {
  const first = anchors[0]
  if (!first) {
    return ''
  }
  const commands = [`M ${first.point.x} ${first.point.y}`]
  const count = closed ? anchors.length : anchors.length - 1
  for (let index = 0; index < count; index += 1) {
    const start = anchors[index]
    const end = anchors[(index + 1) % anchors.length]
    commands.push(
      `C ${start.outgoing.x} ${start.outgoing.y} ${end.incoming.x} ${end.incoming.y} ${end.point.x} ${end.point.y}`,
    )
  }
  if (closed) {
    commands.push('Z')
  }
  return commands.join(' ')
}
```

防御性读取：文档数据异常时不崩溃，非法锚点被过滤、非法数值回退默认值。

```ts
export function readPenPath(props: Record<string, unknown>): PenPath {
  const anchors = Array.isArray(props.anchors) ? props.anchors : []
  return {
    anchors: anchors.filter((anchor): anchor is PenAnchor => isAnchor(anchor)),
    closed: props.closed === true,
    viewHeight: positiveNumber(props.viewHeight, 1),
    viewWidth: positiveNumber(props.viewWidth, 1),
  }
}

function positiveNumber(value: unknown, fallback: number): number {
  const number = Number(value)
  return Number.isFinite(number) && number > 0 ? number : fallback
}

function isAnchor(value: unknown): value is PenAnchor {
  return (
    typeof value === 'object' &&
    value !== null &&
    'point' in value &&
    'incoming' in value &&
    'outgoing' in value &&
    isPoint(value.point) &&
    isPoint(value.incoming) &&
    isPoint(value.outgoing)
  )
}

function isPoint(value: unknown): value is Point {
  return (
    typeof value === 'object' &&
    value !== null &&
    'x' in value &&
    'y' in value &&
    Number.isFinite(value.x) &&
    Number.isFinite(value.y)
  )
}
```

三次贝塞尔极值：控制手柄可以位于局部定界框外，包围盒必须按实际路径求极值。

```ts
/** 三次贝塞尔曲线的内部极值；退化为二次或直线时同样适用。 */
function cubicExtrema(
  start: number,
  outgoing: number,
  incoming: number,
  end: number,
): number[] {
  const a = -start + 3 * outgoing - 3 * incoming + end
  const b = 2 * (start - 2 * outgoing + incoming)
  const c = outgoing - start
  const tolerance =
    Number.EPSILON * Math.max(Math.abs(a), Math.abs(b), Math.abs(c)) * 8
  let roots: number[] = []
  if (Math.abs(a) <= tolerance) {
    if (Math.abs(b) > tolerance) {
      roots = [-c / b]
    }
  } else {
    const discriminant = b * b - 4 * a * c
    if (discriminant >= 0) {
      // 避免两个相近数相减导致其中一个根丢失精度。
      const q = -0.5 * (b + (b < 0 ? -1 : 1) * Math.sqrt(discriminant))
      roots = q === 0 ? [-b / (2 * a)] : [q / a, c / q]
    }
  }
  return roots
    .filter((t) => t > 0 && t < 1)
    .map((t) => cubicValue(start, outgoing, incoming, end, t))
}

function cubicValue(
  start: number,
  outgoing: number,
  incoming: number,
  end: number,
  t: number,
): number {
  const remaining = 1 - t
  return (
    remaining ** 3 * start +
    3 * remaining ** 2 * t * outgoing +
    3 * remaining * t ** 2 * incoming +
    t ** 3 * end
  )
}
```

定界与落盘补丁：输入页面坐标锚点，输出完整元素补丁——绘制完成与锚点编辑共用的落盘格式。

```ts
/** 按实际路径定界，控制手柄可以位于局部定界框外。 */
export function createPenPatch(
  anchors: PenAnchor[],
  closed: boolean,
): Pick<ElementNode, 'height' | 'props' | 'rotation' | 'width' | 'x' | 'y'> {
  const points = anchors.map((anchor) => anchor.point)
  const count = closed ? anchors.length : anchors.length - 1
  for (let index = 0; index < count; index += 1) {
    const start = anchors[index]
    const end = anchors[(index + 1) % anchors.length]
    for (const axis of ['x', 'y'] as const) {
      for (const value of cubicExtrema(
        start.point[axis],
        start.outgoing[axis],
        end.incoming[axis],
        end.point[axis],
      )) {
        points.push({ ...start.point, [axis]: value })
      }
    }
  }
  const padding = 0.5
  const x = Math.min(...points.map((point) => point.x)) - padding
  const y = Math.min(...points.map((point) => point.y)) - padding
  const width = Math.max(...points.map((point) => point.x)) - x + padding
  const height = Math.max(...points.map((point) => point.y)) - y + padding
  function local(point: Point): Point {
    return { x: point.x - x, y: point.y - y }
  }
  return {
    height,
    props: {
      anchors: anchors.map((anchor) => {
        return {
          incoming: local(anchor.incoming),
          outgoing: local(anchor.outgoing),
          point: local(anchor.point),
        }
      }),
      closed,
      fill: 'none',
      stroke: '#333333',
      strokeWidth: 0.4,
      viewHeight: height,
      viewWidth: width,
    },
    rotation: 0,
    width,
    x,
    y,
  }
}

export function penStrokeWidth(props: Record<string, unknown>): number {
  return positiveNumber(props.strokeWidth, 0.4)
}
```

### 元素定义（`element.ts`）

```ts
export const PEN_ELEMENT_TYPE = 'pen-path'
export const PEN_TOOL_ID = `element:${PEN_ELEMENT_TYPE}`

export function createPenElement(): ElementDefinition {
  return {
    createProps() {
      return {
        anchors: [],
        closed: false,
        fill: 'none',
        stroke: '#333333',
        strokeWidth: 0.4,
        viewHeight: 1,
        viewWidth: 1,
      }
    },
    defaultSize: { height: 20, width: 40 },
    getMinSize: () => {
      return { height: 0.1, width: 0.1 }
    },
    icon: 'rename',
    inspectorSections: [
      {
        fields: [
          {
            key: 'stroke',
            get label() {
              return penTrans('stroke')
            },
            type: 'color',
          },
          {
            key: 'strokeWidth',
            get label() {
              return penTrans('strokeWidth')
            },
            min: 0.1,
            step: 0.1,
            type: 'number',
            unit: 'mm',
          },
          {
            key: 'closed',
            get label() {
              return penTrans('closed')
            },
            type: 'boolean',
          },
          {
            key: 'fill',
            get label() {
              return penTrans('fill')
            },
            showIf: (props) => props.closed === true,
            type: 'color',
          },
        ],
        get title() {
          return penTrans('path')
        },
      },
    ],
    get label() {
      return penTrans('tool')
    },
    order: 45,
    shortcut: 'p',
    toHtml({ props }) {
      const path = readPenPath(props)
      const fill = path.closed ? String(props.fill ?? 'none') : 'none'
      return `<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 ${path.viewWidth} ${path.viewHeight}" preserveAspectRatio="none" style="overflow:visible"><path d="${penPathData(path.anchors, path.closed)}" fill="${escapeHtml(fill)}" stroke="${escapeHtml(props.stroke ?? '#333333')}" stroke-width="${penStrokeWidth(props)}" stroke-linecap="round" stroke-linejoin="round" /></svg>`
    },
    toolHints: {
      get create() {
        return penTrans('help')
      },
      get edit() {
        return penTrans('editHelp')
      },
    },
    toPdf({ draw, node, pdf, props }) {
      const path = readPenPath(props)
      const first = path.anchors[0]
      const hasFill = path.closed && !isNoColor(props.fill)
      const hasStroke = !isNoColor(props.stroke)
      if (!first || (!hasFill && !hasStroke)) {
        return
      }
      const scaleX = node.width / path.viewWidth
      const scaleY = node.height / path.viewHeight
      const operations = [
        {
          c: [node.x + first.point.x * scaleX, node.y + first.point.y * scaleY],
          op: 'm',
        },
      ]
      const count = path.closed ? path.anchors.length : path.anchors.length - 1
      for (let index = 0; index < count; index += 1) {
        const start = path.anchors[index]
        const end = path.anchors[(index + 1) % path.anchors.length]
        operations.push({
          c: [
            node.x + start.outgoing.x * scaleX,
            node.y + start.outgoing.y * scaleY,
            node.x + end.incoming.x * scaleX,
            node.y + end.incoming.y * scaleY,
            node.x + end.point.x * scaleX,
            node.y + end.point.y * scaleY,
          ],
          op: 'c',
        })
      }
      if (path.closed) {
        operations.push({ c: [], op: 'h' })
      }
      pdf.saveGraphicsState()
      draw.setDash([])
      draw.setStrokeWidth(penStrokeWidth(props) * Math.sqrt(scaleX * scaleY))
      pdf.setLineCap('round')
      pdf.setLineJoin('round')
      if (hasFill) {
        draw.setFillColor(String(props.fill))
      }
      if (hasStroke) {
        draw.setStrokeColor(String(props.stroke))
      }
      pdf.path(operations)
      if (hasFill && hasStroke) {
        pdf.fillStroke()
      } else if (hasFill) {
        pdf.fill()
      } else {
        pdf.stroke()
      }
      pdf.restoreGraphicsState()
    },
    type: PEN_ELEMENT_TYPE,
  }
}
```

要点：

- **HTML 输出**：`viewBox` 用归一化视图尺寸 + `preserveAspectRatio="none"`，路径跟随包围盒缩放；描边等属性经 `escapeHtml` 转义。
- **PDF 输出**：锚点换算回页面坐标（`scaleX / scaleY`）后构造 `m / c / h` 操作序列，经 `pdf.path(operations)` 输出；按闭合与颜色组合选择 `fill / stroke / fillStroke`。
- **属性面板**：填充字段仅在 `closed` 时显示（`showIf`）；所有 label 经 `penTrans` 取语言包文案。

### 页面坐标换算与锚点编辑（`editing-geometry.ts`）

归一化视图坐标与页面坐标的双向换算，需处理节点缩放与旋转：

```ts
export function penPointToPage(node: ElementNode, point: Point): Point {
  const path = readPenPath(node.props)
  const radians = (node.rotation * Math.PI) / 180
  const x = (point.x / path.viewWidth - 0.5) * node.width
  const y = (point.y / path.viewHeight - 0.5) * node.height
  return {
    x: node.x + node.width / 2 + x * Math.cos(radians) - y * Math.sin(radians),
    y: node.y + node.height / 2 + x * Math.sin(radians) + y * Math.cos(radians),
  }
}

export function penPointFromPage(node: ElementNode, point: Point): Point {
  const path = readPenPath(node.props)
  const radians = (node.rotation * Math.PI) / 180
  const x = point.x - node.x - node.width / 2
  const y = point.y - node.y - node.height / 2
  return {
    x:
      ((x * Math.cos(radians) + y * Math.sin(radians)) / node.width + 0.5) *
      path.viewWidth,
    y:
      ((-x * Math.sin(radians) + y * Math.cos(radians)) / node.height + 0.5) *
      path.viewHeight,
  }
}
```

锚点控制点的移动规则：移动节点坐标时两侧控制柄跟随平移；拖动一侧控制柄时默认镜像对侧，`independent` 时独立调整。

```ts
export type PenControl = keyof PenAnchor

export function movePenControl(
  anchor: PenAnchor,
  control: PenControl,
  point: Point,
  independent: boolean,
): PenAnchor {
  const result = {
    incoming: { ...anchor.incoming },
    outgoing: { ...anchor.outgoing },
    point: { ...anchor.point },
  }
  result[control] = point
  if (control === 'point') {
    for (const handle of ['incoming', 'outgoing'] as const) {
      result[handle] = {
        x: anchor[handle].x + point.x - anchor.point.x,
        y: anchor[handle].y + point.y - anchor.point.y,
      }
    }
  } else if (!independent) {
    const opposite = control === 'incoming' ? 'outgoing' : 'incoming'
    result[opposite] = {
      x: 2 * anchor.point.x - point.x,
      y: 2 * anchor.point.y - point.y,
    }
  }
  return result
}
```

编辑补丁：重新定界时保持已有缩放和旋转，让未修改的锚点在页面上保持原位。

```ts
export function createPenEditPatch(
  node: ElementNode,
  anchors: PenAnchor[],
): ElementPatch {
  const path = readPenPath(node.props)
  const patch = createPenPatch(anchors, path.closed)
  const center = penPointToPage(node, {
    x: patch.x + patch.width / 2,
    y: patch.y + patch.height / 2,
  })
  const width = (patch.width / path.viewWidth) * node.width
  const height = (patch.height / path.viewHeight) * node.height
  return {
    height,
    props: {
      ...node.props,
      anchors: patch.props.anchors,
      viewHeight: patch.height,
      viewWidth: patch.width,
    },
    width,
    x: center.x - width / 2,
    y: center.y - height / 2,
  }
}
```

### 语言包（`locale.ts` + `locales/zh-CN.json`）

```ts
import { createPluginLocale } from '@/locales/plugin-locales'

import messages from './locales/zh-CN.json'

export const penLocale = createPluginLocale('print-studio:pen-tool', {
  'zh-CN': messages,
})

export function penTrans(key: keyof typeof messages): string {
  return penLocale.trans(key)
}
```

```json
{
  "tool": "钢笔",
  "path": "钢笔路径",
  "stroke": "描边颜色",
  "strokeWidth": "描边宽度",
  "closed": "闭合路径",
  "fill": "填充颜色",
  "finish": "完成路径",
  "cancel": "取消路径",
  "removeAnchor": "删除最后一个锚点",
  "finishEdit": "完成锚点拖动",
  "cancelEdit": "取消锚点拖动",
  "editHelp": "拖动方形锚点移动节点，拖动圆形控制柄调整曲线；Alt 拖动锚点拉出控制柄，Alt 拖动控制柄独立调整，Esc 取消当前拖动。",
  "help": "单击添加锚点，按住拖动创建曲线；点击起点闭合，双击或 Enter 完成，Backspace 回退，Esc 取消。"
}
```

### 纯数据资源（`resources.ts`）

```ts
import type { PluginResources } from '@/designer/plugins/types'

import { createPenElement } from './element'
import { penLocale } from './locale'

export const penPluginResources: PluginResources = {
  elements: () => [createPenElement()],
  locales: [penLocale],
}
```

装配时机分两段：

1. **编辑器创建前**：`plugin-bootstrap.ts` 的 `preparePluginRegistries` 把资源并入元素注册表——文档反序列化需要 `pen-path` 定义可用，此时插件上下文尚未就绪。
2. **上下文就绪后**：交互能力（覆盖层、命令）由插件管理器装配。

### 覆盖层调度（`pen-overlay.vue`）

唯一的常驻投稿组件：根据工具与选区状态决定渲染绘制表面还是编辑表面，向每个页面 Teleport 一份，并用 `MutationObserver` 跟踪页面增删。操作提示由元素定义的 `toolHints.create` / `toolHints.edit` 提供，在设计器工具提示栏统一显示；动态文案使用 getter 调用 `penTrans`。

```vue
<script setup lang="ts">
import {
  computed,
  onBeforeUnmount,
  onMounted,
  ref,
  shallowRef,
  watchPostEffect,
} from 'vue'

import type { PluginContext } from '@/designer/plugins/plugin-context'

import { PEN_ELEMENT_TYPE, PEN_TOOL_ID } from './element'
import PenEditSurface from './pen-edit-surface.vue'
import PenSurface from './pen-surface.vue'

const props = defineProps<{ context: PluginContext }>()
const marker = ref<HTMLElement>()
const surfaces = shallowRef<{ id: string; target: HTMLElement }[]>([])
const active = computed(() => props.context.canvas.activeTool === PEN_TOOL_ID)
const editableNode = computed(() => {
  const canvas = props.context.canvas
  if (canvas.activeTool !== 'select' || canvas.previewing || canvas.panning) {
    return undefined
  }
  const selection = canvas.selection
  const node = selection.length === 1 ? selection[0] : undefined
  return node?.type === PEN_ELEMENT_TYPE && node.visible && !node.locked
    ? node
    : undefined
})
const editPageId = computed(() => {
  return props.context.canvas.pages.find((page) => {
    return page.elements.some((node) => node.id === editableNode.value?.id)
  })?.id
})
let observer: MutationObserver | undefined

function syncSurfaces(): void {
  const root = marker.value?.closest<HTMLElement>('[data-designer-shell]')
  const next = props.context.canvas.pages.flatMap((page) => {
    const target = props.context.canvas.surface(page.id, root ?? undefined)
    return target ? [{ id: page.id, target }] : []
  })
  if (
    next.length === surfaces.value.length &&
    next.every(
      (surface, index) =>
        surface.id === surfaces.value[index].id &&
        surface.target === surfaces.value[index].target,
    )
  ) {
    return
  }
  surfaces.value = next
}

watchPostEffect(() => syncSurfaces())
onMounted(() => {
  const root = marker.value?.closest<HTMLElement>('[data-designer-shell]')
  if (root) {
    observer = new MutationObserver(() => syncSurfaces())
    observer.observe(root, { childList: true, subtree: true })
  }
  syncSurfaces()
})
onBeforeUnmount(() => observer?.disconnect())
</script>

<template>
  <span ref="marker" hidden></span>
  <template v-if="active || editableNode">
    <Teleport
      v-for="surface in surfaces"
      :key="surface.id"
      :to="surface.target"
    >
      <pen-surface
        v-if="active"
        :context="context"
        :page-id="surface.id"
        :surface="surface.target"
      />
      <pen-edit-surface
        v-else-if="editableNode && editPageId === surface.id"
        :key="editableNode.id"
        :context="context"
        :node="editableNode"
        :surface="surface.target"
      />
    </Teleport>
  </template>
</template>
```

### 绘制交互（`pen-surface.vue`）

锚点采集状态机与作用域命令。指针事件处理：

```vue
<script setup lang="ts">
// …imports、props、pxPerMm/panning/path 计算属性见源文件

const commandPrefix = `pen.${props.pageId}`
let releaseCommands: (() => void) | undefined

useKeyboardShortcuts(
  [
    { run: () => execute('finish'), shortcut: 'Enter' },
    { run: () => execute('cancel'), shortcut: 'Escape' },
    {
      run: () => execute('removeAnchor'),
      shortcut: ['Backspace', 'Delete', 'Ctrl+z'],
    },
  ],
  { enabled: () => anchors.value.length > 0, target: svg },
)

function execute(action: string): void {
  void props.context.commands.execute(`${commandPrefix}.${action}`)
}

function pointFromEvent(event: PointerEvent): Point {
  const rect = props.surface.getBoundingClientRect()
  return {
    x: (event.clientX - rect.left) / pxPerMm.value,
    y: (event.clientY - rect.top) / pxPerMm.value,
  }
}

function isNearFirst(point: Point): boolean {
  const first = anchors.value[0]?.point
  return (
    anchors.value.length >= 3 &&
    !!first &&
    Math.hypot(point.x - first.x, point.y - first.y) * pxPerMm.value <= 8
  )
}

function cancel(): void {
  releasePointer()
  anchors.value = []
  cursor.value = undefined
  closeCandidate.value = false
}

function finish(closed = false): void {
  if (anchors.value.length < 2) {
    cancel()
    return
  }
  props.context.canvas.add(
    PEN_ELEMENT_TYPE,
    createPenPatch(anchors.value, closed),
    props.pageId,
  )
  cancel()
}

function removeAnchor(): void {
  releasePointer()
  anchors.value.pop()
  closeCandidate.value = false
  if (anchors.value.length === 0) {
    cancel()
  }
}

function onPointerDown(event: PointerEvent): void {
  if (event.button !== 0 || panning.value) {
    return
  }
  event.preventDefault()
  event.stopPropagation()
  svg.value?.focus({ preventScroll: true })
  props.context.canvas.activate(props.pageId)
  const point = pointFromEvent(event)
  if (isNearFirst(point)) {
    finish(true)
    return
  }
  const previous = anchors.value.at(-1)?.point
  if (
    previous &&
    Math.hypot(point.x - previous.x, point.y - previous.y) * pxPerMm.value < 2
  ) {
    return
  }
  anchors.value.push(createAnchor(point))
  dragging.value = anchors.value.length - 1
  pointerId.value = event.pointerId
  svg.value?.setPointerCapture(event.pointerId)
  cursor.value = undefined
}

function onPointerMove(event: PointerEvent): void {
  if (panning.value) {
    return
  }
  const point = pointFromEvent(event)
  if (dragging.value !== undefined) {
    if (event.pointerId !== pointerId.value) {
      return
    }
    const anchor = anchors.value[dragging.value]
    const distance =
      Math.hypot(point.x - anchor.point.x, point.y - anchor.point.y) *
      pxPerMm.value
    if (distance >= 3) {
      anchor.outgoing = point
      anchor.incoming = {
        x: 2 * anchor.point.x - point.x,
        y: 2 * anchor.point.y - point.y,
      }
    }
    return
  }
  cursor.value = point
  closeCandidate.value = isNearFirst(point)
}

function safelyRun(action: () => void): void {
  try {
    action()
  } catch (error) {
    cancel()
    captureError(error)
  }
}

function captureError(error: unknown): void {
  void props.context.errors.capture(error, { source: 'plugin.pen' })
}

watch(
  () => props.context.canvas.activeTool,
  (tool) => {
    if (tool !== PEN_TOOL_ID) {
      cancel()
    }
  },
)

onMounted(() => {
  releaseCommands = props.context.commands.registerScoped([
    {
      id: `${commandPrefix}.finish`,
      run: () => finish(),
      get title() {
        return penTrans('finish')
      },
    },
    {
      id: `${commandPrefix}.cancel`,
      run: () => cancel(),
      get title() {
        return penTrans('cancel')
      },
    },
    {
      id: `${commandPrefix}.removeAnchor`,
      run: () => removeAnchor(),
      get title() {
        return penTrans('removeAnchor')
      },
    },
  ])
})
onBeforeUnmount(() => {
  cancel()
  releaseCommands?.()
})
</script>
```

交互阈值汇总：

| 行为         | 阈值 / 条件                |
| ------------ | -------------------------- |
| 闭合完成     | 锚点 ≥ 3 且距首点 ≤ 8px    |
| 忽略重叠点击 | 距上一锚点 < 2px           |
| 拖出控制柄   | 拖动距离 ≥ 3px，两侧镜像   |
| 预览跟随     | 未拖拽时路径实时包含光标点 |

模板部分是铺满页面的 SVG 覆盖层，锚点与控制柄按 `1 / pxPerMm` 反向缩放，保证显示尺寸不随画布缩放变化：

```vue
<template>
  <svg
    ref="svg"
    data-pen-overlay
    class="pen-surface"
    :class="{
      'pen-surface--panning': panning,
      'pen-surface--closing': closeCandidate,
    }"
    width="100%"
    height="100%"
    tabindex="-1"
    :aria-label="penTrans('help')"
    @pointerdown="safelyRun(() => onPointerDown($event))"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="cancel"
    @lostpointercapture="onPointerUp"
    @pointerleave="onPointerLeave"
    @dblclick.stop.prevent="execute('finish')"
    @contextmenu.stop.prevent="execute('cancel')"
  >
    <title>{{ penTrans('help') }}</title>
    <g :transform="`scale(${pxPerMm})`" pointer-events="none">
      <path
        :d="path"
        fill="none"
        stroke="#287dff"
        :stroke-width="1.5 / pxPerMm"
      />
      <g v-for="(anchor, index) in anchors" :key="index">
        <line
          :x1="anchor.incoming.x"
          :y1="anchor.incoming.y"
          :x2="anchor.outgoing.x"
          :y2="anchor.outgoing.y"
          stroke="#287dff"
          :stroke-width="1 / pxPerMm"
        />
        <circle
          :cx="anchor.incoming.x"
          :cy="anchor.incoming.y"
          :r="2 / pxPerMm"
          fill="#287dff"
        />
        <circle
          :cx="anchor.outgoing.x"
          :cy="anchor.outgoing.y"
          :r="2 / pxPerMm"
          fill="#287dff"
        />
        <rect
          :x="anchor.point.x - 3 / pxPerMm"
          :y="anchor.point.y - 3 / pxPerMm"
          :width="6 / pxPerMm"
          :height="6 / pxPerMm"
          fill="white"
          stroke="#287dff"
          :stroke-width="1 / pxPerMm"
        />
      </g>
    </g>
  </svg>
</template>

<style scoped>
.pen-surface {
  position: absolute;
  inset: 0;
  z-index: var(--z-index-canvas-selection-handle, 100);
  overflow: hidden;
  outline: none;
  cursor: crosshair;
  touch-action: none;
}
.pen-surface--panning {
  pointer-events: none;
}
.pen-surface--closing {
  cursor: cell;
}
</style>
```

### 锚点编辑交互（`pen-edit-surface.vue`）

transient 编辑会话的完整生命周期：打开 → 拖动更新 → 提交 / 回滚。

```vue
<script setup lang="ts">
// …imports、props 见源文件

const drag = shallowRef<{
  anchors: PenAnchor[]
  control: PenControl
  edit: PluginElementEdit
  index: number
  node: ElementNode
  origin: Point
  pointerId: number
  pullHandles: boolean
}>()
const commandPrefix = `pen.edit.${props.node.id}`
let releaseCommands: (() => void) | undefined

function execute(action: string): void {
  void props.context.commands.execute(`${commandPrefix}.${action}`)
}

function pagePoint(event: PointerEvent): Point {
  const rect = props.surface.getBoundingClientRect()
  return {
    x: (event.clientX - rect.left) / pxPerMm.value,
    y: (event.clientY - rect.top) / pxPerMm.value,
  }
}

function finish(keep: boolean): void {
  const current = drag.value
  if (!current) {
    return
  }
  drag.value = undefined
  if (keep) {
    current.edit.finish()
  } else {
    current.edit.cancel()
  }
  releasePointer(current.pointerId)
}

function onPointerDown(
  event: PointerEvent,
  index: number,
  control: PenControl,
): void {
  if (event.button !== 0 || props.context.canvas.panning) {
    return
  }
  event.preventDefault()
  event.stopPropagation()
  finish(false)
  const edit = props.context.canvas.beginEdit(props.node.id)
  if (!edit) {
    return
  }
  const pullHandles = control === 'point' && event.altKey
  drag.value = {
    anchors: readPenPath(props.node.props).anchors,
    control: pullHandles ? 'outgoing' : control,
    edit,
    index,
    node: props.node,
    origin: penPointFromPage(props.node, pagePoint(event)),
    pointerId: event.pointerId,
    pullHandles,
  }
  svg.value?.focus({ preventScroll: true })
  svg.value?.setPointerCapture(event.pointerId)
}

function onPointerMove(event: PointerEvent): void {
  const current = drag.value
  if (
    !current ||
    event.pointerId !== current.pointerId ||
    props.context.canvas.panning
  ) {
    return
  }
  const point = penPointFromPage(current.node, pagePoint(event))
  const anchor = current.anchors[current.index]
  const target = {
    x: anchor[current.control].x + point.x - current.origin.x,
    y: anchor[current.control].y + point.y - current.origin.y,
  }
  const anchors = current.anchors.map((anchor, index) => {
    return index === current.index
      ? movePenControl(
          anchor,
          current.control,
          target,
          event.altKey && !current.pullHandles,
        )
      : anchor
  })
  if (!current.edit.update(createPenEditPatch(current.node, anchors))) {
    finish(false)
  }
}

function onPointerUp(event: PointerEvent): void {
  if (event.pointerId === drag.value?.pointerId) {
    safelyRun(() => finish(true))
  }
}

function safelyRun(action: () => void): void {
  try {
    action()
  } catch (error) {
    finish(false)
    void props.context.errors.capture(error, { source: 'plugin.pen.edit' })
  }
}

watch(
  () => props.context.canvas.panning,
  () => finish(false),
)
onMounted(() => {
  releaseCommands = props.context.commands.registerScoped([
    {
      id: `${commandPrefix}.cancel`,
      run: () => finish(false),
      get title() {
        return penTrans('cancelEdit')
      },
    },
    {
      id: `${commandPrefix}.finish`,
      run: () => finish(true),
      get title() {
        return penTrans('finishEdit')
      },
    },
  ])
})
onBeforeUnmount(() => {
  finish(false)
  releaseCommands?.()
})
</script>
```

模板中每个锚点渲染一个方形节点与两个圆形控制柄，控制点按 `data-pen-control` / `data-anchor-index` 标记并各自响应 `pointerdown`（完整模板与样式见源文件）。

### 画布预览（`pen-preview.vue`）

预览组件与元素定义分离，仅在插件装配层合并：

```vue
<script setup lang="ts">
import { computed } from 'vue'

import type { ElementNode } from '@/core/types'

import { penPathData, penStrokeWidth, readPenPath } from './geometry'

const props = defineProps<{ node: ElementNode; pxPerMm: number }>()
const path = computed(() => readPenPath(props.node.props))
const data = computed(() => penPathData(path.value.anchors, path.value.closed))
</script>

<template>
  <svg
    width="100%"
    height="100%"
    :viewBox="`0 0 ${path.viewWidth} ${path.viewHeight}`"
    preserveAspectRatio="none"
    class="pen-preview"
  >
    <path
      :d="data"
      :fill="path.closed ? String(node.props.fill ?? 'none') : 'none'"
      :stroke="String(node.props.stroke ?? '#333333')"
      :stroke-width="penStrokeWidth(node.props)"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
  </svg>
</template>
```

## 安装与验证

### 默认装配（内置）

钢笔插件是内置插件，宿主无需任何代码即可使用。装配点有两处：

- `designer/plugins/builtins.ts` 登记 `penToolPreset`——一个 `DesignerPlugin` 包装，装配时检查 `context.plugins.has(penToolPlugin.manifest.id)` 防止重复安装，卸载时 `context.plugins.dispose` 反向清理。
- `designer/plugins/plugin-bootstrap.ts` 把 `penPluginResources` 预注册进元素注册表与语言包，保证文档加载前 `pen-path` 可解析。

### 单独安装

业务集成拿到 `penToolPlugin`（带清单的 `PluginDefinition`）后走标准插件生命周期：

```ts
const studio = createDesigner({})
await studio.use(penToolPlugin) // 安装并启用
// 运行时管理
studio.plugins.disable('print-studio:pen-tool') // 停用，覆盖层与元素预览回收
studio.plugins.enable('print-studio:pen-tool') // 重新启用
studio.plugins.uninstall('print-studio:pen-tool') // 卸载，恢复被替换的定义
```

状态变化派发 `plugin:registered` / `plugin:state-changed` / `plugin:disposed` 事件。

### 验证清单

- [ ] 工具栏出现「钢笔」（快捷键 `p`），激活后工具提示栏显示绘制提示，单选可编辑路径时显示编辑提示。
- [ ] 单击加锚点、按住拖出曲线、点击起点闭合、双击 / Enter 完成、Backspace 回退、Esc 取消。
- [ ] 完成后生成可选中元素，属性面板可编辑描边 / 填充 / 闭合。
- [ ] 选中单个路径（选择工具）进入锚点编辑，拖动锚点与控制柄，撤销一次回到拖动前。
- [ ] 缩放、旋转路径后再次编辑，未拖动的锚点不发生页面位移。
- [ ] 平移画布（空格 + 拖动）时钢笔覆盖层不拦截指针。
- [ ] 导出 HTML / PDF，路径形状与画布一致（含闭合填充）。
- [ ] 停用插件后工具与覆盖层消失；已绘路径保留在文档中。

端到端验收参考 `src/plugins/pen/__tests__/pen.e2e.ts`，其中演示了经 `ctx.plugins.dispose('print-studio:pen-tool')` 的卸载路径。

## 自查清单

- [ ] 权限按需声明，未声明的能力没有通过任何途径绕过访问。
- [ ] 所有注册（元素、slot、命令、语言包、监听）都纳入了清理路径（返回值 / `ctx.onDispose` / 组件卸载钩子）。
- [ ] 文档修改全部经过 `ctx.canvas` / `ctx.document`，没有在插件内另存文档副本。
- [ ] 连续交互使用 `beginEdit` transient 更新，操作结束提交一次历史；异常与元素失效路径有回滚。
- [ ] 元素定义不导入 Vue 组件，预览组件在插件装配层合并。
- [ ] 界面文案进插件语言包，不在代码里硬编码。
- [ ] 插件停用 / 卸载后，画布与文档状态回到安装前的等价状态。
