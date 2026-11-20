# 术语目录

本文件是 [AGENTS.md](../AGENTS.md) 的术语约束，适用于需求描述、vibe coding 提示词、界面文案、文档与新增代码命名。代码路径相对于项目根目录。

## 使用规则

- 同一概念使用同一标准术语；界面上的相同能力不因元素类型不同而改名。
- 界面使用中文标准名称，代码优先复用下表中的英文标识；既有 API、文档 JSON 键和命令 ID 不因文案调整而重命名。
- 别名仅用于理解历史描述，不作为新增文案。技术说明允许使用更精确的几何、渲染术语，不强行替换专业词汇。
- 新概念先查本目录与现有契约；确实无法归入已有概念时，补充定义、代码映射和适用边界，再实现功能。
- 发现历史文案不一致时，按本目录在对应共享定义处修正，不在各组件中重复覆盖，不为术语统一改变业务行为。

## 文档与元素

| 标准术语 | 英文 / 代码映射 | 含义与边界 |
| --- | --- | --- |
| 设计器 | Designer / `packages/print-studio/src/designer/` | 编辑打印文档的完整交互界面，不是输出解析器。 |
| 编辑器上下文 | Editor Context / `EditorContext` | 访问状态、事件、命令、插件和注册表的统一运行时入口。 |
| 文档 | Document / `PrintDocument` | 保存页面、元素、数据源与循环区块的 JSON 模型。 |
| 模板 | Template / `renderPrintTemplate` | 文档作为可注入业务数据的打印模板时的称呼，不是另一份编辑状态。 |
| 页面 | Page / `PageNode` | 文档中的单个打印页面，具有物理尺寸、背景、元素和参考线。 |
| 画布 | Canvas / `canvas-stage.vue` | 承载页面的编辑视图，可平移、缩放；不是页面或纸张本身。 |
| 元素 | Element / `ElementNode` | 页面中的可编辑对象；不要将打印元素泛称为 Vue“组件”或“控件”。 |
| 元素定义 | Element Definition / `ElementDefinition` | 描述一种元素的属性、交互能力与输出能力，不是元素实例。 |
| 图层 | Layer / `layers-panel.vue` | 元素在图层面板中的呈现及叠放关系，没有独立图层模型，一个元素即一个图层。 |
| 图层组 | Layer Group / `ElementGroup`、`store.elementGroup`、`core/element-group.ts` | 容器内叠放连续、可嵌套的一组元素，是通用分组机制；只表达成员关系，不改变元素扁平存储与渲染输出。显隐与锁定落到成员元素，折叠态为界面状态。不同于循环区块与跟随块。 |
| 定界框元素 | Box-based Element / `x/y/width/height/rotation` | 几何由矩形框及旋转值表达的元素。 |
| 点驱动元素 | Point-based Element / `pointBased`、`points` | 几何由页面坐标顶点表达；包围盒为派生值，节点 `rotation` 恒为 0。 |
| 循环区块 | Repeat Group / `RepeatGroup`、`store.repeatGroup` | 同一页面上一组元素绑定数组后重复排布；不是普通分组或嵌套容器。 |

内置元素名称以 `packages/print-studio/src/elements/definitions/` 的 `label` 为准：

| 标准名称 | 类型标识  | 别名与边界                                           |
| -------- | --------- | ---------------------------------------------------- |
| 文本     | `text`    | 不称“文字组件”。                                     |
| 矩形     | `rect`    | 可配置圆角，不另称“方框元素”。                       |
| 圆形     | `ellipse` | 当前界面名称；几何可呈椭圆，技术说明可称“椭圆”。     |
| 线条     | `line`    | “直线”“线段”为几何描述，工具与元素名称统一为“线条”。 |
| 图片     | `image`   | 不与导出图片格式混淆。                               |
| 条形码   | `barcode` | “条码”为简称，新增元素名称使用“条形码”。             |
| 二维码   | `qrcode`  | 当前实现为 QR Code。                                 |
| 表格     | `table`   | 打印元素，不是数据源或数据库表。                     |

## 界面区域

| 标准术语 | 代码入口 | 含义与边界 |
| --- | --- | --- |
| 菜单栏 | `packages/print-studio/src/designer/components/bars/menu-bar.vue` | 顶部命令菜单。 |
| 主题 | Theme / `ThemeMode`、`store.ui.themeMode` | 设计器与打印预览界面的浅色、深色或跟随系统外观设置，不改变打印页面内容与颜色。 |
| 工具栏 | `packages/print-studio/src/designer/components/bars/tool-bar.vue` | 选择、抓手及元素创建工具，不指顶部菜单。 |
| 工具选项栏 | `packages/print-studio/src/designer/components/bars/options-bar.vue` | 当前工具及编辑选项区域。 |
| 属性面板 | `packages/print-studio/src/designer/components/panels/control-panel.vue` | 右侧属性编辑区域；“控制栏”为历史称呼。 |
| 元素设置 | `packages/print-studio/src/designer/components/dialogs/element-dialog.vue` | 单元素的独立属性弹窗，与属性面板复用字段；“弹窗设置”为现有入口文案。 |
| 图层面板 | `packages/print-studio/src/designer/components/panels/layers-panel.vue` | 元素列表、叠放顺序、显隐与锁定操作区域。 |
| 信息栏 | `packages/print-studio/src/designer/components/panels/info-bar.vue` | 底部坐标、选区尺寸、页码与缩放信息。 |
| 工具提示栏 | Tool Hint Bar / `packages/print-studio/src/designer/components/panels/status-hints.vue` | 信息栏上方固定预留的操作提示区域，根据当前工具与选区显示提示；插件可临时覆盖提示内容。不同于工具选项栏和信息栏。 |
| 标尺 | `packages/print-studio/src/designer/components/stage/ruler.vue` | 展示毫米刻度，零点为活动页面左上角，可拖出参考线。 |

## 变换与编辑

共享变换字段入口：`packages/print-studio/src/designer/components/panels/transform-fields.ts`。属性面板与元素设置必须复用此处定义。

| 标准术语 / 字段文案 | 英文 / 代码映射 | 含义与边界 |
| --- | --- | --- |
| 变换 | Transform | 位置、尺寸和旋转等几何编辑的统称。 |
| 位置（X、Y） | Position / `x`、`y` | 相对所属页面左上角的坐标，单位 mm；不是屏幕像素。 |
| 页面位置 | Page Origin / `PageNode.position`、`store.view.originOf` | 页面左上角在画布全局空间的位置；与元素局部坐标解耦，换算统一经 `core/coordinate-space.ts` 与 `store.view.toLocal` / `toGlobal`。 |
| 宽、高 | Width / Height / `width`、`height` | 定界框元素的尺寸，单位 mm。 |
| 长度 | Length / 点驱动元素的 `width` 编辑字段 | 首末顶点间的距离，单位 mm；不是包围盒宽，也不是多段路径总长。 |
| 旋转 | Rotation / `rotation` 编辑字段 | 所有元素调整方向的统一界面名称，单位 °；不用“角度”作为该字段的另一名称。 |
| 不透明度 | Opacity / `opacity` | 0 为完全透明，1 为完全不透明；不称“透明度”，避免数值方向相反。 |
| 移动 | Move / `translateNodePatch` | 改变元素在页面内的位置。 |
| 平移画布 | Pan / 抓手工具 `hand` | 改变编辑视图位置，不修改元素坐标。 |
| 调整尺寸 | Resize / `resize-strategies.ts` | 修改元素几何尺寸；技术描述中“元素缩放”属于此概念。 |
| 画布缩放 | Zoom / `store.view.zoom` | 改变视图显示比例，不改变打印物理尺寸；“放大”“缩小”为操作名称。 |
| 选区 | Selection / `store.selection` | 当前选中元素集合，不是文档里的持久化分组；“框选”为产生选区的操作。 |
| 选择框 | Selection Overlay / `selection-overlay.vue` | 选中状态的可视覆盖层与操作手柄，不是可打印元素。 |
| 定界框 / 包围盒 | Bounding Box / `Rect`、`rotatedAabb` | 定界框用于描述元素几何；轴对齐包围盒用于覆盖实际范围，两者在旋转后可能不同。 |
| 参考线 | Guide / `Guide`、`store.guide` | 页面上的编辑辅助线，不是线条元素，不参与打印输出。 |
| 吸附 | Snap / `snapToElements`、`snapToGuides`、`snapToGrid` | 拖动时贴合目标；吸附提示线是临时反馈，不是持久化参考线。 |
| 对齐 | Align / `store.element.align` | 按边缘或中心对齐元素；单选相对页面，多选相对选区。 |
| 分布 | Distribute / `store.element.distribute` | 水平或垂直均匀安排多个元素，与对齐不同。 |
| 创建副本 | Duplicate / `edit.duplicate` | 直接生成元素副本；与需经过剪贴板的“复制”“粘贴”区分。 |
| 撤销 / 重做 | Undo / Redo / `store.history` | 恢复文档历史，不等同于取消选择或关闭弹窗。 |

### “旋转”统一决议

- 属性面板和元素设置中，线条与其他元素的方向编辑统一显示为“旋转”，复用同一个 `rotationField`。
- 定界框元素读取并修改 `node.rotation`，绕元素中心旋转。
- 线条等点驱动元素通过首末点方向角显示数值；现有编辑保持首点与首末点距离不变，更新末点，节点 `rotation` 仍为 0。不因统一文案改成绕中心旋转。
- “角度”“方向角”仍可用于几何算法与技术说明，如 `pointsDirectionDeg`、`segmentEndpointAtAngle`；它们不是第二套界面字段名称。

## 数据与输出

| 标准术语 | 英文 / 代码映射 | 含义与边界 |
| --- | --- | --- |
| 数据源 | Data Source / `DataSource`、`store.dataSource` | 模板级数据声明，`key` 对应打印输入顶层键，`type` 声明该值的类型。 |
| 字段树 | Schema / `DataSource.schema` | 对象字段或数组项字段；与属性面板 Schema（`InspectorField`）按上下文区分。 |
| 示例数据 | Sample Data / `sampleData` | 设计时预览和默认输入使用的数据，不等同于实际打印输入。 |
| 打印数据 | Print Input / 渲染入口 `input` | 渲染模板时注入的实际业务数据。 |
| 数据上下文 | Data Context / `DataContext` | 处理根数据、循环上下文、路径解析与表达式求值。 |
| 数据绑定 | Data Binding / `bindings`、`resolveBindings` | 将元素属性关联到数据字段的机制，包含表达式与结构化绑定。 |
| 绑定表达式 | Binding Expression / `{{ 路径 \| 格式化 }}` | 字符串属性中的数据取值与格式化表达式。 |
| 绑定路径 | Binding Path / `collection`、`columns[].bind` 等 | 定位数据的路径；路径自身不包含 `{{ }}`。 |
| 序号列 | Row Number Column / `columns[].rowNumber` | 表格中自动生成从 1 开始的明细行号的列，不同于零基循环索引 `$index`。 |
| 数据预览 | Data Preview / `previewWithData` | 在编辑画布中使用示例数据解析元素，不是打印预览。 |
| 打印预览 | Print Preview / `preview-dialog.vue` | 查看注入打印数据后的输出效果及绑定告警。 |
| 文档展开 | Document Expansion / `expandDocument` | 解析绑定、物化循环区块并自动分页，不是修改原始模板。 |
| 解析器 | Parser / `DocumentParser` | 将文档转换为 HTML、PDF 等输出的可替换实现，不泛称为设计器或组件。 |
| 导出 | Export / `parseToHtml`、`parseToPdfBlob` 等 | 生成 HTML、PDF、JSON 等文件；与调用浏览器打印的“打印”区分。 |

## 扩展与运行时

| 标准术语 | 英文 / 代码映射 | 含义与边界 |
| --- | --- | --- |
| 插件目录 | Plugin Directory / `packages/print-studio/src/plugins/` | 存放可选业务能力与外部服务集成插件；每个插件使用独立子目录组织，不等同于设计器内置插件目录。 |
| 注册表 | Registry / `elementRegistry`、`parserRegistry` | 按标识注册和查找能力，不通过硬编码类型分支扩展。 |
| 插件 | Plugin / `PluginDefinition`、`DesignerPlugin` | 安装一组相关能力并负责卸载清理；业务集成使用 `PluginDefinition` 与受权限约束的 `PluginContext`，内置插件使用 `DesignerPlugin`。 |
| 命令 | Command / `CommandRegistry` | 菜单、快捷键等动作的统一执行入口，ID 如 `edit.undo`。 |
| 事件 | Event / `DesignerEventMap`、`ctx.events` | 已发生的状态或动作通知，语义事件如 `selection:changed`。 |
| 状态动作 | Store Action / `store.element.update` 等 | 修改领域状态的方法；泛化事件格式为 `action:<子域>.<动作>`，与命令 ID 区分。 |
| 领域异常 | Designer Exception / `DesignerException` | 用户需要知道的操作失败，统一汇入 `ctx.errors`；预期取消与校验分支不是异常。 |

## Vibe Coding 描述示例

- “在线条和矩形的属性面板、元素设置中，将方向编辑字段统一命名为‘旋转’，保留各自现有几何行为。”
- “增加画布缩放选项，不改变页面尺寸与元素尺寸。”
- “给图片元素增加可绑定属性，通过元素定义声明字段，复用数据绑定和属性面板机制。”
- “为循环区块增加排布能力，复用文档展开流程，不引入第二份文档状态。”

提交前检查：标准名称是否一致、是否复用共享字段或注册入口、是否误改 JSON/API 标识、是否将显示名称相同误解为底层几何完全相同。架构与扩展约束仍以 [architecture.md](architecture.md)、[coding-rules.md](coding-rules.md)、[extension-guide.md](extension-guide.md) 为准。
