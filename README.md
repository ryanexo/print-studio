# Print Studio · Web 打印组件

一个浏览器端打印解决方案：Photoshop 风格的**可视化设计器** + 可整体替换的**解析器**（HTML / PDF）。设计器输出 JSON 文档，解析器把 JSON 转换为可直接 `window.print()` 的 HTML 或可直接下载的 PDF。

技术栈：Vite + Vue 3 + TailwindCSS 4 + TypeScript（无 UI 组件库依赖，界面全部手写）。

项目保持高度抽象，大量功能做到可替换、可插拔、可扩展，无写死的代码。 **开发前必读 [AGENTS.md](AGENTS.md)**：分层依赖、事件 / 命令 / 插件系统的使用方式与硬约束。

需求沟通与 vibe coding 使用 [术语目录](docs/glossary.md)，统一领域概念、界面文案与代码命名。

## 快速开始

```bash
npm install
npm run dev        # http://localhost:5188
npm run build      # vue-tsc 类型检查 + 生产构建
```

## 目录结构

```
src/
├── core/                    # 框架无关的核心层（不依赖 Vue 组件）
│   ├── types.ts             # 文档模型：PrintDocument / PageNode / ElementNode / 数据源 / 循环区块
│   ├── element-registry.ts  # ★ 元素注册中心：设计器与解析器共同的扩展点
│   ├── document-model.ts    # 文档 CRUD、种子文档、宽容反序列化
│   ├── data-source.ts       # ★ 数据源：Schema 推断、示例输入构建
│   ├── data-context.ts      # ★ 数据上下文：路径解析 / 格式化 / 绑定表达式求值
│   ├── document-expand.ts   # ★ 文档展开：绑定解析 + 循环区块物化与自动分页
│   ├── geometry.ts          # 矩形 / 旋转 / 包围盒 / 缩放手柄数学
│   ├── units.ts             # mm / pt / px 换算
│   ├── pointer-drag.ts      # 通用指针拖拽会话
│   └── render/              # 渲染原语：颜色、虚线、HTML 转义、文本排版测量、
│                            #   条码 / 二维码 / 图片栅格化、PdfDraw（jsPDF 封装）
├── elements/                # 内置元素（每个定义 = 设计器能力 + 解析器能力）
│   ├── definitions/         # 文本 / 矩形 / 圆形 / 线条 / 图片 / 条形码 / 二维码 / 表格
│   ├── previews/            # 画布内的设计时预览组件
│   ├── shared/              # 元素间共享的样式构建
│   └── index.ts             # 注册入口
├── designer/                # 设计器（Photoshop 风格 UI）
│   ├── components/          # 菜单栏 / 工具栏 / 选项栏 / 画布 / 标尺 / 页面视图 /
│   │                        #   选中覆盖层 / 属性面板 / 图层面板 / 信息栏 / 对话框
│   ├── interactions/        # 拖拽移动 / 框选 / 缩放 / 旋转 / 吸附 / 创建 / 参考线
│   ├── stores/              # Pinia 编辑器状态（文档 / 选区 / 历史 / 视图 / 剪贴板）
│   └── services/            # 舞台坐标换算、打印与下载、文档级动作
├── parser/                  # ★ 解析器（可整体替换）
│   ├── types.ts             # DocumentParser 接口 + ParserRegistry
│   ├── html/                # JSON → 可 window.print() 的完整 HTML
│   ├── pdf/                 # JSON → PDF（jsPDF）
│   └── index.ts             # parseToHtml / parseToPdfBlob / parserRegistry
└── styles/                  # Tailwind 入口与全局样式
```

## 架构：一切由注册表驱动

### 元素定义（ElementDefinition）

一个元素 = 一份定义。注册后**自动获得**：工具栏按钮、快捷键、拖拽创建、画布预览、Schema 驱动的属性面板、图层面板、HTML 解析、PDF 解析、撤销重做、复制粘贴……

```ts
// src/elements/index.ts 中登记即可
elementRegistry.register(defineElement({
  type: 'my-element',
  label: '我的元素',
  icon: 'rect',
  order: 90,
  defaultSize: { width: 40, height: 20 },
  createProps: () => ({ /* ... */ }),
  inspectorSections: [ /* 属性面板 Schema：number/string/select/color/boolean/image/table */ ],
  previewComponent: MyPreview,          // 设计时预览（Vue 组件）
  toHtml: (ctx) => '<div>...</div>',    // HTML 解析钩子（XHTML 片段）
  toPdf: (ctx) => { ctx.draw.rect(...) }, // PDF 解析钩子（PdfDraw 原语）
}))
```

没有任何硬编码的 `if (type === 'text')` 分支 —— 工具栏、画布、面板、两个解析器全部遍历注册表工作。删除一个注册，该元素即从整个系统消失。

内置元素的纯定义不导入 Vue 组件，预览由设计器的 `elementPreviewsPlugin` 装配。需要独立解析的自定义元素也应分离预览注册，`previewComponent` 可以省略。结构化数据绑定通过定义的 `resolveBindings` 能力处理，核心管线只负责调度能力与通用表达式求值。

### 点驱动元素（pointBased）

定界框元素由 `x/y/width/height + rotation` 表达几何；**点驱动元素**（线，以及后续的钢笔路径）的真身是顶点序列 `node.points`（页面坐标 mm），`x/y/width/height` 只是点集的派生包围盒，`rotation` 恒为 0。定义里声明 `pointBased` 能力即可接入整套交互——设计器没有任何 `if (type === 'line')` 分支：

```ts
pointBased: {
  createPoints: (start, end) => [start, end],           // 创建工具：起点 → 终点两段式
  hitTest: ({ points, node, point }) => ...,            // 图形本体命中（否则退化为包围盒）
  migrateRect: (node) => ...,                           // 旧定界框数据自动迁移为点集
}
```

选择框显示顶点手柄（可拖拽，Shift 约束 45°、三级点吸附）而非 8 向缩放 + 旋转手柄；移动 / nudge / 对齐 / 多选缩放 / 复制粘贴 / 循环区块展开经 `translateNodePatch` / `scaleNodePatch`（core/geometry.ts）自动连带平移、缩放顶点。新增多顶点元素（如钢笔路径）只需在 `createPoints` / `migrateRect` 里给出点集，交互与渲染管线全部复用。

### 解析器（DocumentParser）

```ts
export interface DocumentParser<TOutput, TOptions> {
  id: string
  label: string
  parse(document: PrintDocument, options?: TOptions): Promise<TOutput>
}
```

- **HTML 解析器**：输出完整 HTML（`@page` 尺寸、mm 物理单位、分页 CSS、屏幕预览样式与打印样式隔离），可直接交给 `window.print()` 或浏览器打开。
- **PDF 解析器**：jsPDF（mm 坐标）。无旋转元素走矢量路径（纯拉丁文本用内置字体保持矢量锐利，含中文的文本经离屏 Canvas 按 300dpi 光栅化保证字形正确）；旋转元素统一把同一份 HTML 输出经 SVG foreignObject 光栅化，任何元素旋转后都能正确输出。整体替换：实现接口后 `parserRegistry.register(...)`。

### 解析器独立使用（脱离设计器）

```ts
import {
  parseToHtml,
  parseToPdfBlob,
  renderPrintTemplate,
  renderPrintTemplatePdf,
} from '@/parser'
import type { PrintDocument } from '@/core/types'

const html = await parseToHtml(doc) // → 完整 HTML 字符串（原始模板直出）
const blob = await parseToPdfBlob(doc) // → PDF Blob

// 打印渲染主入口：注入真实数据（数据绑定 + 循环区块在此层解析）
const input = {
  data: { orderNo: 'SO202611030001', amount: 1280.5, date: '2026-11-03' },
  customer: { name: '某某科技有限公司', phone: '13800000000' },
  items: [{ name: '商品 A', quantity: 2, amount: 100 }],
}
const { html, warnings } = await renderPrintTemplate(doc, input) // → 注入数据后的 HTML
const { blob } = await renderPrintTemplatePdf(doc, input) // → 注入数据后的 PDF
```

## 数据源与数据绑定

模板的数据管线分四层，全部在渲染前由「数据上下文」完成解析，HTML / PDF 解析器只消费解析后的具体文档：

```
数据源管理（模板级） → 数据上下文（解析绑定 / 循环展开 / 格式化） → 组件数据绑定 → 渲染引擎
```

### 数据源（Data Source，模板级）

- 存于 `PrintDocument.dataSources`：`{ key, label, schema, sampleData? }`。 `key` 即打印输入 `input` 的顶层键；`schema` 是可独立维护的字段树 —— **没有真实数据也能声明结构**，绑定选择器据此展示可选字段； `sampleData` 用于画布「数据预览」与默认打印输入（缺省时按 schema 生成占位值）。
- 菜单「数据 → 数据源管理」：手工维护字段树（支持嵌套 object / array），或粘贴示例 JSON 一键「按示例生成结构」。

### 组件数据绑定（两层机制）

1. **内嵌表达式**（字符串类属性）：文本内容、二维码 / 条形码编码值、图片地址等直接写 `{{ 路径 | 格式化 }}`，如 `单号：{{ data.orderNo }}`、`{{ data.amount | currency:¥:2 }}`。格式化器：`number:2`、`thousand`、`currency:¥:2`、`date:yyyy-MM-dd`、`upper` / `lower`。
2. **结构化绑定**（`ElementNode.bindings`）：表格行绑定数组 `{ rows: 'items' }`，每列通过 `columns[].bind` 声明相对取值字段（如 `name`），渲染时逐行生成行数据。循环区块成员内的绑定使用相对路径（如 `{{ name }}`），逐项取当前元素值；`$index` 取当前序号。

路径解析顺序：`$index` → 循环栈（由内向外）→ 根数据。属性面板中带 🔗 按钮的字段即可绑定：点击打开三层选择器（选数据源 → 展开字段树 → 点字段自动生成表达式），表达式亦可手动输入；schema 根部的数组字段为「透明根」，其绑定路径就是数据源键（如 `items`）。

### 循环区块（RepeatGroup，复杂布局的循环上下文）

存于 `PrintDocument.repeatGroups`：一组扁平页面元素 + 绑定的数组路径。渲染时：

- 数组每一项生成一份元素副本（首副本保持原位），按**纵向堆叠**（明细区块）或 **网格平铺**（每商品一张标签）排布，间距 / 列数可配；
- 副本超出页高**自动分页**——非成员的静态元素（标题 / 表头 / 页脚）在每个输出页上重复；
- 成员内绑定在副本的循环上下文中解析：相对路径逐项取值，同一数组驱动多页打印。

交互：多选元素 → 右键 / 菜单「数据 → 组合为循环区块…」绑定数组；画布显示区块虚线框与角标（点击角标选中成员）；顶部「数据预览」开关可按示例数据即时查看绑定效果。

## 设计器能力清单

| 类别 | 能力 |
| --- | --- |
| 面板 | 菜单栏（文件/编辑/视图/页面/导出）、左侧工具栏、顶部工具选项栏、右侧属性控制栏、图层面板（含图层设置：不透明度/显隐/锁定/重命名/拖拽排序）、底部信息栏（光标坐标 / 选区尺寸 / 页码 / 缩放） |
| 画布 | 多页连续排列、滚动、Ctrl+滚轮以光标为锚缩放、空格/中键平移、适应窗口、1:1、mm 标尺（刻度自适应 + 光标指示线）、从标尺拖出参考线（拖出页面删除）、网格显示与吸附 |
| 选择 | 单击 / Shift 加选、橡皮筋框选（相交选中）、全选、多选整体移动与缩放（角手柄） |
| 变换 | 8 向缩放手柄（旋转状态下锚点固定）、Shift 等比、旋转手柄（Shift 吸附 15°）、方向键微移（Shift 步进）、数字输入精确变换 |
| 吸附 | 三级吸附：其他元素边/中心、参考线、网格；命中时显示粉色提示线 |
| 排版 | 6 向对齐（单选相对页面 / 多选相对选区）、水平/垂直分布、置顶/上移/下移/置底 |
| 编辑 | 撤销/重做（100 步快照）、复制/剪切/粘贴/克隆、文本双击画布内联编辑（支持自动高度）、锁定/隐藏、右键上下文菜单、图片文件拖入页面直接创建 |
| 数据 | 数据源管理（Schema 字段树 + 示例 JSON 推断）、三层绑定选择器（数据源 → 字段树 → 表达式，支持手动输入）、表格行数组绑定与列字段绑定、循环区块（纵向堆叠 / 网格平铺 / 自动分页）、画布「数据预览」、打印数据 JSON 编辑 |
| 输出 | 打印预览（数据注入 + 绑定告警展示）、直接打印、导出 HTML / PDF / JSON、打开 JSON |
| 其他 | 自动保存（localStorage）与恢复、多页管理（添加/复制/删除/页面设置/纸张预设）、文档重命名、宽容的 JSON 导入校验 |

## 快捷键

| 按键 | 功能 | 按键 | 功能 |
| --- | --- | --- | --- |
| V / H | 选择 / 抓手 | T / R / E / L | 文本 / 矩形 / 圆形 / 线条 |
| I / B / Q / G | 图片 / 条码 / 二维码 / 表格 | Ctrl+Z / Ctrl+Shift+Z | 撤销 / 重做 |
| Ctrl+C / X / V | 复制 / 剪切 / 粘贴 | Ctrl+D | 创建副本 |
| Ctrl+A | 全选 | Del / Backspace | 删除 |
| Ctrl+]/[ | 上移 / 下移一层 | 方向键 | 微移 1mm（Shift 5mm） |
| Ctrl+= / Ctrl+- | 缩放 | Ctrl+0 / Ctrl+1 | 适应窗口 / 1:1 |
| Ctrl+S / Ctrl+O | 保存 / 打开 JSON | Ctrl+P | 打印 |

## 扩展架构：Context / 事件 / 命令 / 插件

设计器运行时由四层可插拔设施组成，新扩展**不改任何现有文件**：

```
main.ts: installDesigner(app)   ← 创建全局单例 + provide + window.__designer（仅 dev）
   │
EditorContext（src/designer/context/editor-context.ts）
   ├─ events    mitt 强类型事件总线（src/core/events.ts，50+ 语义事件 + '*' 通配）
   ├─ commands  CommandRegistry（快捷键 / 菜单 / 编程调用的统一命令层）
   ├─ plugins   PluginManager（插件安装与卸载，内置能力本身即插件）
   ├─ elements / parsers        ← 复用元素 / 解析器注册表
   ├─ store()   惰性获取 Pinia 编辑器聚合 store（领域子 store 的统一入口）
   └─ getSelection()            ← 当前选中集门面（ids / nodes / bounds / primary）
```

- **状态**：`editor-store.ts` 负责装配 `document`、`page`、`element`、`selection`、`guide`、`history`、`clipboard`、`repeatGroup`、`dataSource`、`view`、`ui`、`plugin` 子 store。统一通过 `ctx.store()` 访问，例如 `store.guide.add(pageId, 'horizontal', 20)`、`store.history.undo()`。文档模型唯一存放于 `store.document.data`，所有文档修改共享同一历史栈；持久化编辑默认入历史，连续操作显式传入 `{ transient: true }`，完成后调用 `store.history.commit()`。
- **语义查询**：状态始终公开，按需使用 `store.view.getLayout(pageId)`、`store.page.get(id)`、`store.element.getMany(ids)`、`store.selection.has(id)` / `getNodesOnPage(pageId, { visible: true })`、`store.repeatGroup.getByPage(pageId)` / `getByElements(ids)` / `getMembers(id)`、`store.guide.get(pageId, guideId)`、`store.dataSource.get(key)` 等领域 API。`selection.primary` 为文档顺序首个选中元素，`single` 仅在恰好选中一个时有值；`unlockedNodes` 只过滤锁定状态。查询保持响应性但不产生 action 事件，既有 `element.find`、`repeatGroup.find` / `findByElement` 也不再派发查询 action 事件；简单读取和展示映射可继续直接使用公开状态。
- **事件**：各子 store 的状态与动作由 `store-event-bindings` 零侵入地翻译为事件（`selection:changed`、`element:added`、`history:pushed`、`clipboard:*`、 `dialog:*`…）；拖拽经 `pointer-drag` 广播 `drag:start/end`；命令执行广播 `command:*`。任意子 store action 自动获得泛化 `action:<子域>.<动作>` 事件，如 `action:guide.add`、`action:history.undo`。
- **命令**：一切快捷键与菜单条目都是命令（`edit.undo`、`view.zoomFit`…）。声明 `shortcut` 即获得按键，声明 `group/order` 即出现在顶部菜单；同 id 重新注册可整条替换内置行为。
- **插件**：实现 `DesignerPlugin` 并 `ctx.plugins.use(...)`，setup 内可监听事件、注册命令、注册元素/解析器，返回清理函数即可被卸载（可插拔）。

```ts
import type { DesignerPlugin } from '@/designer/plugins/types'
import { getEditorContext } from '@/designer/context/editor-context'

const myPlugin: DesignerPlugin = {
  name: 'my:align-pack',
  setup(ctx) {
    // 1. 监听全局事件
    const off = ctx.events.on('selection:changed', ({ nodes }) => {
      console.log('当前选中', nodes.length, '个元素')
    })
    // 2. 注册命令：自动获得快捷键与菜单能力（group/order 决定菜单位置）
    ctx.commands.register({
      id: 'my.packLeft',
      title: '向左紧凑排列',
      shortcut: 'Ctrl+Shift+L',
      group: 'edit',
      order: 30,
      dividerBefore: true,
      run: () => {
        /* ... */
      },
    })
    // 3. 读取全局状态（含当前选中元素）
    ctx.getSelection() // { ids, nodes, bounds, primary }
    return off // 返回清理函数 → ctx.plugins.dispose('my:align-pack') 可卸载
  },
}

getEditorContext().plugins.use(myPlugin) // 组件外 / 控制台安装
// dev 模式控制台：window.__designer.events.on('*', console.log)
```

## 已知取舍

- HTML 的 `@page size` 每个文档只支持一种（浏览器限制），以第一页尺寸为准；多页尺寸不一致时后续页面按各自尺寸渲染。
- PDF 中文文本为 300dpi 光栅（浏览器无法内嵌系统中文字体），英文/数字为矢量；文本不可选中。如需可选中文字，可为 PDF 解析器扩展字体子集内嵌策略（只需替换 `core/render/pdf-draw.ts` 的文本路径）。
- 打印建议使用 Chrome / Edge。

## 扩展指南

- **新元素**：仿照 `src/elements/definitions/rect-element.ts` 写一份定义并在 `src/elements/index.ts` 登记，工具栏 / 面板 / 解析器全部自动生效。
- **新解析器**（例如图片、打印机直连指令）：实现 `DocumentParser` 接口并注册。
- **新命令 / 快捷键 / 菜单项**：注册命令（见上文「扩展架构」），不必修改 designer-shell 或任何组件。
- **响应编辑器事件**：`ctx.events.on(...)`（见 `core/events.ts` 的事件目录）。
- **新纸张预设**：向 `core/types.ts` 的 `PAGE_PRESETS` 追加。
- **新字体**：向 `core/render/text-layout.ts` 的 `FONT_FAMILIES` 追加（中文字体会自动走 PDF 光栅路径）。
