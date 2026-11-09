# Print Studio

浏览器端打印文档设计与输出工具。通过可视化设计器编辑 JSON 文档，注入业务数据后生成 HTML、PDF，或调用浏览器打印。当前仓库提供独立 Web 应用、可嵌入 Vue 组件，以及不依赖设计器界面的打印运行时。

文档模型、数据绑定和布局计算位于核心层；元素定义提供编辑能力声明和输出钩子；设计器通过上下文、领域 store、命令、事件与插件组织交互。项目没有服务端程序、数据库或内置业务数据接口，实际数据由调用方传入。

## 阅读导航

- [lib 模式 API 文档](docs/lib/index.md)：VitePress 接入指南与自动生成的公开 API 参考；运行 `pnpm docs:dev` 本地阅读，`pnpm docs:build` 构建静态站点。
- [启动、构建与部署](#启动构建与部署)
- [技术栈与项目结构](#技术栈与项目结构)
- [架构：一切由注册表驱动](#架构一切由注册表驱动)
- [文档模型与编辑状态](#文档模型与编辑状态)
- [核心业务流程](#核心业务流程)
- [在业务项目中接入](#在业务项目中接入)
- [配置说明](#配置说明)
- [扩展架构](#扩展架构)
- [开发规范与验证](#开发规范与验证)
- [输出边界与排查](#输出边界与排查)

## 启动、构建与部署

### 环境与安装

使用 Node.js 22.12+ 的 22.x，或 Node.js 24.x，并安装 pnpm。当前 Vite 7 要求 Node.js `^20.19.0 || >=22.12.0`，Vitest 5 要求 `^22.12.0 || ^24.0.0 || >=26.0.0`。根 `package.json` 没有声明 `engines` 或固定 pnpm 版本；依赖安装以 `pnpm-lock.yaml` 为准。

```bash
pnpm install --frozen-lockfile
pnpm dev
```

开发服务监听所有地址，配置端口为 `5188`，通常通过 `http://localhost:5188` 访问；实际地址以 Vite 输出为准。

### 可用命令

| 命令 | 实际行为 |
| --- | --- |
| `pnpm dev` | 启动独立设计器开发服务 |
| `pnpm typecheck` | `vue-tsc --noEmit` |
| `pnpm build` | 类型检查，再依次构建 Web 应用与组件库 |
| `pnpm build:web` | 类型检查并构建 Web 应用到 `dist/` |
| `pnpm build:lib` | 类型检查并构建 ES 模块库、类型声明和 CSS 到 `lib/` |
| `pnpm preview` | 使用 Vite 预览 Web 构建结果 |
| `pnpm pack:lib` | 构建组件库后执行 `npm pack ./lib` |
| `pnpm publish:lib` | 构建组件库后执行 `npm publish ./lib`，会实际发布 |
| `pnpm test` | 执行 `vitest run` |
| `pnpm lint` / `pnpm lint:oxlint` | ESLint / Oxlint 检查 |
| `pnpm format:check` / `pnpm format` | Prettier 检查 / 写入格式化结果 |

嵌入示例直接导入 `print-studio` 的包导出，首次运行前先执行 `pnpm build:lib`。

### 部署 Web 应用

```bash
pnpm build:web
pnpm preview
```

将完整 `dist/` 部署到静态 HTTP 服务。`vite.config.ts` 使用 `base: './'`，资源采用相对路径；部署到子目录时保留构建目录结构。页面、JS、CSS 和 Worker 资源都需要可访问，不能只复制 `index.html`。

当前没有基于 URL 的页面路由、后端代理或业务接口配置。独立应用默认在当前浏览器 localStorage 中保存文档；静态部署本身不提供用户隔离、远端保存或多端同步。业务保存通过嵌入组件的 `onSave` 接入。

### 组件库产物

`vite.lib.config.ts` 生成 ES 模块，不生成 UMD 或 CommonJS 包。`build/package-plugin.ts` 根据根包配置生成 `lib/package.json`，移除开发脚本、`private` 等字段并重写导出路径；库包 README 来自 `docs-human/LIBRARY-README.md`。根包为 `private: true`，打包和发布脚本面向 `lib/`。

库构建将 Vue、Pinia、`vue-i18n`、`tdesign-icons-vue-next` 标为外部依赖；Vue 是 peer dependency（`^3.5.0`）。`build/scoped-css-plugin.ts` 将产物 CSS 选择器限制到 `.print-studio` 下，跳过关键帧内部规则。业务项目可安装 `pnpm pack:lib` 生成的本地压缩包验证接入。

## 技术栈与项目结构

### 技术栈

以下为 `package.json` 声明的主要版本范围，精确版本见锁文件。

| 职责 | 技术 |
| --- | --- |
| 应用与组件 | Vue `^3.5.45`、TypeScript `~5.8.3`，Vue SFC 与 TSX |
| 构建 | Vite `^7.3.7`、`@vitejs/plugin-vue`、`vite-plugin-dts` |
| UI 与样式 | TDesign Vue Next `^1.20.11`、TDesign Icons、Tailwind CSS `^4.3.5` |
| 状态与交互 | Pinia `^3.0.4`、VueUse `^15.0.0` |
| 事件与工具 | mitt `^3.0.1`、es-toolkit、uuid v7 标识生成 |
| 输出 | jsPDF `^3.0.4`、JsBarcode `^3.12.3`、qrcode `^1.5.4` |
| 国际化 | vue-i18n `^11.4.18`，当前内置 `zh-CN` |
| 质量检查 | Vitest `^5.1.0`、Vue Test Utils、jsdom、ESLint、Oxlint、Prettier |

`build/shared-config.ts` 统一 Vue、Tailwind、TDesign 按需导入和 `@` → `src/` 别名，Worker 格式为 ES。源码中的 `<t-*>` 组件由自动导入插件处理。

### 目录与入口

```text
.
├── .agents/                     Agent 架构、编码、扩展与术语约束
├── build/                       构建共享配置、包元数据与 CSS 作用域插件
├── docs/                        项目使用指南与 API 文档（docs/lib/ 为 VitePress 站点）
├── scripts/                     浏览器交互与国际化验证脚本
├── src/
│   ├── main.ts                  启动加载状态、延迟加载 bootstrap 与失败重试
│   ├── bootstrap.ts             Vue/Pinia/设计器/国际化装配与挂载
│   ├── app.vue                  独立应用根错误边界与 DesignerShell
│   ├── index.ts                 包主入口：打印运行时、公共类型与错误运行时
│   ├── vue.ts                   Vue 入口：PrintDesigner、上下文工厂与相关类型
│   ├── runtime/                 实例注册表、打印门面、iframe 预览与打印
│   ├── core/
│   │   ├── types.ts             文档、页面、元素、数据源与区块模型
│   │   ├── document-model.ts    创建、克隆、反序列化、页面模板物化
│   │   ├── element-registry.ts  元素契约与注册表
│   │   ├── data-*.ts            数据源、字段路径、绑定求值与格式化
│   │   ├── document-expand.ts   数据展开的总编排入口
│   │   ├── document-variable*   文档变量注册与最终页码求值
│   │   ├── repeat-*.ts          循环区块排布与副本展开
│   │   ├── follow-*.ts          跟随关系验证与设计时布局
│   │   ├── flow-expand.ts       跟随链与跨页输出布局
│   │   ├── page-layout.ts       页边距与内容区域
│   │   ├── geometry.ts          点、矩形、包围盒、平移与缩放
│   │   ├── events.ts            类型化事件总线与事件契约
│   │   └── render/              文本、颜色、图片、条码、二维码与 PDF 原语
│   ├── elements/
│   │   ├── definitions/         八种内置元素的纯定义
│   │   ├── previews/            Vue 画布预览组件
│   │   ├── shared/              表格模型、布局、合并与 HTML/PDF 共用逻辑等
│   │   └── index.ts             builtinElements 与全局注册入口
│   ├── parser/                  HTML/PDF 解析、预处理、运行时与 Worker 通信
│   ├── designer/
│   │   ├── print-designer.vue   可嵌入组件与实例生命周期
│   │   ├── context/             上下文注入、实例工厂与独立应用单例入口
│   │   ├── stores/              聚合编辑器及领域子 store
│   │   ├── commands/            命令契约、注册表、内置命令与快捷键适配
│   │   ├── events/              store/注册表到事件总线的绑定
│   │   ├── plugins/             内置插件与插件管理器
│   │   ├── interactions/        创建、移动、框选、变换、吸附与参考线
│   │   ├── services/            文档动作、文件输出、坐标与资源服务
│   │   ├── components/          菜单栏、画布、面板、对话框、字段与绑定选择器
│   │   ├── ui/                  通用界面部件、图标与背景预设
│   │   └── presets.ts           宿主数据源/页面模板预设插件
│   ├── components/              通用表单、弹窗、浮层、按钮组和错误边界
│   ├── composables/             键盘作用域、JSON 输入与层级服务适配
│   ├── locales/                 唯一 i18n 运行时、加载器与翻译 JSON
│   └── styles/                  Tailwind 入口与 TDesign 主题
├── vite.config.ts               Web 应用配置
├── vite.lib.config.ts           组件库配置
└── pnpm-workspace.yaml          依赖构建许可等 pnpm 配置
```

测试位于各模块的 `__tests__/`，与实现就近存放。

## 架构：一切由注册表驱动

### 分层与运行入口

`core` 提供模型和能力契约，`elements`、`parser`、`designer` 复用核心能力。`core/parser` 不引入设计器或 Vue 组件。共享国际化通过 `locales/runtime.ts` 使用唯一 vue-i18n 实例，因此“脱离设计器”不代表没有 Vue 生态依赖，也不代表全部输出能力可以在无 DOM 环境执行。

| 入口 | 状态与资源 |
| --- | --- |
| 独立应用 `installDesigner(app)` | 全局上下文、全局元素/解析器注册表和应用 Pinia；安装 Vue/浏览器错误适配器；dev 环境暴露 `window.__designer` |
| `createEditorContext(options)` / `<PrintDesigner>` | 私有 Pinia、事件总线、错误运行时、元素/解析器注册表及输出服务；默认关闭文档存储与界面偏好持久化；可销毁 |
| `createPrintStudio(options)` | 独立注册表、渲染与浏览器输出服务，不创建设计器 store 或 UI |

组件内使用 `useEditorContext()` 获取注入的上下文；独立应用组件外可使用 `getEditorContext()`。嵌入场景应持有 `ready` 返回的上下文，避免误取独立应用单例。实例销毁会卸载插件、清空监听、释放输出服务与私有 Pinia。

### 注册点

- `ElementRegistry` 按 `type` 提供工具、属性、交互和输出能力，列表按 `order/type` 排序。
- `ParserRegistry` 按 `id` 提供解析器，内置为 `html/pdf`。
- `CommandRegistry` 统一菜单、快捷键和编程调用，同 ID 注册会替换整条定义。
- `PluginManager` 执行 `setup(ctx)` 并保存清理函数，同名重复安装跳过，全部卸载按安装逆序执行。
- 其他注册点包括面板、布局规则、文档变量、表单控件、表单布局及属性控件适配。

元素/解析器注册表遇到重复标识会抛错，直接替换时先 `unregister`。实例工厂的 `elements/parsers` 选项会在内置能力基础上按标识覆盖。注册表没有统一的插件所有权清理机制，扩展须自行释放资源；命令可复用 `registerScoped` 的恢复能力。

## 文档模型与编辑状态

### JSON 模型

定义见 `src/core/types.ts`，当前 `DOCUMENT_VERSION` 为 `'1.0'`。

| 模型 | 字段与语义 |
| --- | --- |
| `PrintDocument` | `version/name/pages`；可选 `dataSources/repeatGroups/followBlocks/templates` |
| `PageNode` | `id/name/width/height/background/elements/guides`；可选 `margins/templateId` |
| `ElementNode` | `id/type/name`、定界框与旋转、`visible/locked/opacity/props`；可选 `points/bindings` |
| `DataSource` | `key/label/schema`，可选 `description/sampleData`；`key` 对应打印输入顶层键 |
| `RepeatGroup` | 页面、成员 ID、数组路径、纵向/网格方向、列数、间距与定位模式 |
| `FollowBlock` | 页面、成员 ID、目标引用与 `gap`；目标为元素、循环区块或跟随区块 |
| `PageTemplate` | 页面公共内容：`page` 容器、背景、继承及奇偶页/对页设置 |

页面坐标、尺寸、参考线和页边距使用 mm，旋转使用度，字体大小使用 pt。视图按 `96 / 25.4` 将 mm 换为 CSS px，再乘画布缩放比例；画布缩放不改变文档物理尺寸。

`page.elements` 数组顺序就是叠放顺序，索引 0 在底层，没有独立图层模型。参考线不参与打印；`locked` 约束编辑，`visible` 决定输出。

普通元素使用定界框并绕中心旋转。点驱动元素以页面坐标 `points` 为真实几何，定界框为派生值，节点 `rotation` 为 0。移动和缩放必须使用通用几何能力同步处理点集，不能只改定界框。

### 领域状态与历史

`designer/stores/editor-store.ts` 通过依赖注入装配子 store，对外提供命名空间 API：

| 子 store | 职责 |
| --- | --- |
| `document` | 唯一文档 `data`、加载、新建、重命名、快照、保存与脏状态 |
| `page/template/scope` | 页面管理、页面模板管理与编辑、当前编辑作用域 |
| `element/selection/clipboard` | 元素修改、选区/内联编辑状态、复制粘贴 |
| `guide/dataSource/repeatGroup/followBlock` | 参考线、数据源、循环区块、跟随关系 |
| `history/layout` | 统一快照历史、可注册布局规则 |
| `view/panel/ui/zIndex` | 视图与工具、面板布局、对话框/提示、浮层层级 |
| `config/rendering/plugin` | 渲染配置、渲染执行与最近执行信息、插件安装状态 |

组件通过 action 修改状态，扩展从 `ctx.store()` 进入，不直接实例化子 store。公开状态可直接读取；带参查询以 computed 返回函数实现，不产生 `action:*` 事件。例如 `page.get(id)`、`element.getMany(ids)`、`repeatGroup.getMembers(id)`。

`ctx.getSelection()` 返回 `ids/nodes/bounds/primary`；`primary` 是文档顺序首个选中元素，空选区的 `bounds` 为 `null`。查询返回当前模型引用；需要交给宿主保存时使用 `document.getDocument()` 获取深拷贝。

历史最多保留 100 个快照，涵盖页面、模板、数据源、循环与跟随区块。`history.commit()` 先应用布局规则，再去重提交；撤销/重做重新应用布局并清理临时交互。加载文档重置历史，新建文档进入历史，可撤销。

支持 `MutationOptions` 的动作默认提交历史；拖动或连续输入使用 `{ transient: true }`，结束时统一提交。`history.commit({ coalesce: key })` 可合并 800ms 内同键操作。新增持久化状态须纳入文档与历史流程，不能另存一份页面/元素副本。

### 导入与保存

`deserializeDocument(raw, elements?)` 校验基础结构、补默认值，调用元素归一化与点集迁移，返回 `{ document, skippedTypes }`。未知类型会被跳过，无效跟随引用会被清理；导入前应注册自定义元素。缺少页面等结构错误使用领域异常报告。

独立应用深度监听文档变化，延迟 600ms 写入 `print-studio:document`，启动时优先恢复；损坏则报告错误并回退到初始文档。嵌入实例默认 `storage: false`，可注入同步 `get/set` 适配器。

`dirty` 比较当前 JSON 与最近保存基线。`document.save()` 将快照交给 `onSave`，重复并发保存共享 Promise；成功后基线更新到该快照，保存期间的新编辑仍为脏。自动存储不等同于业务保存。

`file.save` 有 `onSave` 时调用业务保存，否则下载 JSON。直接调用组件暴露的 `save()` 必须配置 `onSave`，否则抛错。

## 核心业务流程

### 编辑与交互

菜单/快捷键 → `commands.execute` → 领域 action → 状态更新 → 布局/历史提交 → 绑定层派生事件 → Vue 更新界面。

交互位于 `designer/interactions/`，复用 `core/pointer-drag.ts` 拖拽会话与舞台坐标服务。创建、文件拖入、内联编辑、测量和命中等差异通过元素能力声明。预览组件只负责图形和命中区，锁定、草稿、工具权限由 `element-renderer.vue` 统一控制。

当前内置文本、矩形、圆形、线条、图片、条形码、二维码、表格八种元素。设计器支持多页纵向/横向/网格排列、页面模板、面板停靠/浮动/标签组、标尺、参考线、页边距、网格与吸附、框选、变换、对齐分布、层级、复制粘贴、撤销重做和文本内联编辑。属性面板与元素设置复用字段定义。

### 数据源与绑定

数据源声明结构和示例，不执行网络请求。`schema` 支持 `object/array/string/number/boolean/date`，嵌套结构使用 `children`。数据源管理支持手工字段树和按示例 JSON 推断；`buildSampleInput(document)` 优先使用示例，否则按结构构建占位输入。

字符串属性支持 `{{ 路径 | 格式化器:参数 }}`：

```text
单号：{{ order.number }}
{{ order.amount | currency:¥:2 }}
{{ order.createdAt | date:yyyy-MM-dd HH:mm:ss }}
{{ items[0].name }}
```

路径优先取 `$index`，再由内到外查询循环项，最后查根数据。`$index` 从 0 开始。格式化器为 `number/thousand/currency/date/upper/lower`。当前语法是路径加一个格式化器，不执行任意 JavaScript。缺失取值、未知表达式格式化器等通过告警收集器反馈。

结构化绑定位于 `node.bindings`，由 `ElementDefinition.resolveBindings` 求值。例如 `bindings.rows = 'items'` 绑定表格行，`columns[].bind` 为当前行相对字段。钩子返回新 `props` 与可选 `skipKeys`，防止生成数据再次被通用表达式解析。

画布“数据预览”使用示例输入解析元素展示，不等于完整展开分页。打印预览对话框可编辑实际输入 JSON、显示告警并加载最终 HTML。设计器输出未传数据时使用示例输入；对话框内输入不会修改数据源示例。

### 文档展开与分页

带数据输出通过 `prepareDocument` → `expandDocument` → HTML/PDF 解析器：

1. 验证跟随关系，创建根数据和文档变量绑定会话。
2. 逐源页面解析属性及结构化绑定，使用 `measureSize` 计算内容尺寸。
3. 展开循环区块、分页元素和跟随链，以最终页布局与页边距计算可用区域。
4. 按最终页码解析页面模板与奇偶页内容，模板元素放在页面元素下方。
5. 总页数确定后求值文档变量，返回具体页面文档与 `warnings`，不回写设计器模板。

**循环区块**：同页扁平元素集合绑定数组，每项生成一组副本；支持纵向堆叠、网格、列数、间距及 `fixed/flow` 定位。网格列数受可用宽度限制，多个区块使用布局游标续排。空数组不生成成员副本，非数组绑定产生告警；无法放入内容区的副本报领域错误。普通展开路径中非成员静态元素随输出页重复。

**跟随区块**：成员整体定位到目标最终底部加 `gap`；目标可为同页独立元素、循环区块或另一跟随区块，支持链式关系。成员不能与其他跟随/循环区块重叠，禁止跨源页面目标和循环依赖。目标跨页时取最后片段为锚点；当前页放不下则整体移到下一页内容区顶部，不沿用前页间距。区块自身不拆页，超大区块或成员需多块分页时会报错。实现见 `follow-block.ts`、`follow-layout.ts`、`flow-expand.ts`。

**页边距**：参与吸附、布局和分页，不给所有元素额外叠加坐标偏移；坐标仍相对页面原点。内容区宽高必须有效，续页使用其对应模板的尺寸与边距。

### 页面模板与文档变量

页面模板位于 `PrintDocument.templates`，用于公共页面内容，区别于“整个文档作为业务打印模板”。`page.templateId` 默认引用内置 `template-blank`，`template-none` 明确表示无模板。内置空白模板不可删除但可编辑。旧文档导入有兼容逻辑，不应直接按新模板文档解释所有缺省引用。

支持 `baseTemplateId` 继承、`oddPages/evenPages` 范围和 `facingPages/evenPage` 对页内容。祖先到派生内容依次叠加，背景优先取更近定义，模板元素位于页面元素下方。模板参与尺寸与边距解析，续页按最终页码选择模板；循环继承会报错。

`template/scope` store 切换模板编辑作用域，进入/退出清理选区等状态；解除关联通过 `template.detach` 处理。不要自行复制模板元素替代引用管理。

文档变量在最终分页后求值，同次解析共享 `now`，页码从 1 开始：

```text
第 {{ $document.pageNumber }} / {{ $document.pageCount }} 页
{{ $document.documentName }} · {{ $document.pageName }}
{{ $document.now | date:yyyy-MM-dd HH:mm:ss }}
```

### 表格共用实现

定义位于 `elements/definitions/table-element.ts`；模型、列宽、行高、合并与输出位于 `elements/shared/table-*.ts`，由画布、HTML、PDF 共用。

- 行来自静态 `rows` 或数组绑定；列宽支持固定毫米、百分比、权重与上下限。
- 支持多行表头及合并、静态单元格合并、相邻同值合并、字段合并规则；分页时切片合并范围。
- 样式优先级为单元格/汇总覆盖 → 列 → 表格默认；支持表头独立样式、换行、空值文本、斑马纹和边框。
- `heightMode: 'auto'` 按内容测量，`fixed` 使用定界框高度；分页还取决于 `pagination` 与布局，不只看节点高度。
- 分页参数为 `crossPage/repeatHeader/rowsPerPage/fillEmptyRows/positionMode`；续页区分原 Y 与内容区顶部续排。
- 汇总支持文本和求和，`eachPage` 为当页小计，`lastPage` 为全量合计；分页阶段写入结果，避免渲染时按切片误算。
- `normalizeProps/getMinSize/measureSize/paginate/resolveBindings` 分别负责迁移、交互下限、测量、切块与绑定。

### 渲染运行时与 Worker

`createRenderRuntime` 统一执行 HTML/PDF，返回 `warnings` 与 `execution`。后者包含 `backend/durationMs`，主线程路径可能有 `reason`；设计器通过 `store.rendering.lastExecution` 查看最近成功执行信息。

| 后端     | 执行方式                                |
| -------- | --------------------------------------- |
| `main`   | 主线程预处理并调用解析器                |
| `worker` | Worker 预处理并生成 HTML                |
| `hybrid` | Worker 预处理，主线程完成 HTML/PDF 输出 |

默认关闭 Worker，独立应用在 `bootstrap.ts` 显式开启。启用后仍检查环境、解析器身份、元素能力与文档变量清单。自定义解析器、元素、被改写的相关能力或文档变量通常走主线程；依赖 DOM 的测量也可能使展开留在主线程。内置条形码/二维码 HTML 使用混合路径，PDF 绘制留在主线程。

Worker 不会序列化注册表函数，`worker-capabilities.ts` 与内置清单比对；给自定义元素添加 `worker` 字段不会自动获得 Worker 执行。协议、任务取消、超时和错误重建见 `worker-protocol.ts`、`worker-client.ts`、`worker-handler.ts`。Worker 运行失败会报告错误，不会在主线程自动重试。支持 `AbortSignal`，销毁释放 Worker 并使未完成结果失效。

## 在业务项目中接入

### 包导出边界

| 导入路径 | 内容 |
| --- | --- |
| `print-studio` | `createPrintStudio`、公共文档类型、`trans`、错误运行时与输出选项类型 |
| `print-studio/vue` | `PrintDesigner/createEditorContext`、上下文/插件/预设/存储类型 |
| `print-studio/designer` | 命令式挂载 `mountPrintDesigner` 及挂载选项类型 |
| `print-studio/runtime` | 纯输出运行时 `createPrintRenderer` |
| `print-studio/core` | 元素/页面/模板工厂、反序列化、元素注册表/定义、领域异常与模型类型 |
| `print-studio/style.css` | 兼容保留的作用域样式导出；设计器样式由库自管，无需显式导入 |

只有这些路径声明在 `package.json.exports`。下文 `@/…` 是仓库源码入口，不是发布包的深层导入 API。例如 `@/parser` 的便捷函数没有直接从包主入口导出。仅导入 `core` 不自动装配全部内置元素，应显式注册或使用运行时的注册表。

### 直接生成输出

在安装本地库包的 Vue 业务项目中，无需挂载设计器：

```ts
import type { PrintDocument } from 'print-studio'
import { createPrintStudio } from 'print-studio'
import { createElement, createPage, DOCUMENT_VERSION } from 'print-studio/core'

const studio = createPrintStudio({ rendering: { worker: true } })
const page = createPage()
page.elements.push(
  createElement(
    'text',
    { props: { text: '订单：{{ order.number }}' }, x: 20, y: 20 },
    studio.elements,
  ),
)
const template: PrintDocument = {
  name: '订单',
  pages: [page],
  version: DOCUMENT_VERSION,
}
const input = { order: { number: 'SO-001' } }
const htmlResult = await studio.toHTML(template, input)
const pdfResult = await studio.toPDF(template, input)
console.log(htmlResult.warnings, htmlResult.execution, pdfResult.blob)

studio.dispose()
```

`toHTML` 返回 `{ html, warnings, execution }`，`toPDF` 返回 `{ blob, warnings, execution }`，只生成结果，不下载。`preview(template, input, options?)` 返回 iframe、`close()` 和告警，未指定容器则创建全屏预览；`print(...)` 等待隐藏 iframe 资源后调用浏览器打印并返回告警，不代表实际打印完成。

运行时深拷贝输入模板和数据，失败通过实例 `errors` 捕获后继续 reject，宿主仍需处理 Promise。预览用完调用 `close()`，业务卸载时调用 `studio.dispose()`。浏览器输出选项为 `container/signal/timeoutMs`。

### 嵌入 Vue 设计器

```vue
<script setup lang="ts">
import type { PrintDocument } from 'print-studio'
import { PrintDesigner } from 'print-studio/vue'

const props = defineProps<{ document: PrintDocument }>()
const emit = defineEmits<{ save: [document: PrintDocument] }>()

async function saveDocument(document: PrintDocument): Promise<void> {
  emit('save', document)
}
</script>

<template>
  <div style="height: 800px">
    <PrintDesigner
      :initial-document="props.document"
      :on-save="saveDocument"
      :storage="false"
    />
  </div>
</template>
```

示例将快照交给宿主；实际远端保存应在 `saveDocument` 内等待持久化完成后再 resolve，失败抛错。组件内部创建 Pinia，无需为该组件再安装宿主 Pinia。容器需要明确高度；默认工作区最小尺寸由 CSS 变量控制，初始为 `1024px × 640px`。

事件为 `ready(context)`、`dirty-change(boolean)`、`error(error)`；`error` 覆盖组件捕获、命令错误及暴露保存方法的失败，不是所有 `ctx.errors` 的统一订阅接口。组件 ref 暴露 `context/getDocument/loadDocument/save/isDirty`。

props 包括 `initialDocument/onSave/storage/settings/elements/parsers/plugins/presets/rendering/ui/zIndex`。`initialDocument` 引用变化会加载文档；插件、注册表等配置在创建时装配，并非所有 props 都被动态监听。运行时调整通过 `ready` 上下文 action 或重建组件完成。

### 嵌入非 Vue 页面

非 Vue 宿主使用与 Vue `createApp().mount()` 同构的实例 API：

```ts
import { createPrintStudio } from 'print-studio'

const ps = createPrintStudio({ storage: false })

await ps.mount({ el: '#designer' }) // 容器选择器或 HTMLElement
ps.document.rename('订单模板')
ps.unmount() // 卸载界面，工作区保留，可再次 mount
ps.dispose() // 页面退出时释放工作区
```

`mount()` resolve 即界面就绪；失败或就绪前卸载时 reject，由调用方清理。界面配置（`ui/settings/zIndex/plugins/presets`）与回调（`onDirtyChange/onError`）作为 `mount` 选项传入；工作区创建选项仍在 `createPrintStudio` 配置。

### 源码层直接调用解析器

```ts
import type { PrintDocument } from '@/core/types'
import {
  parseToHtml,
  renderPrintTemplate,
  renderPrintTemplatePdf,
} from '@/parser'

async function renderDocument(document: PrintDocument): Promise<void> {
  const rawHtml = await parseToHtml(document)
  const input = { order: { number: 'SO-001' } }
  const htmlResult = await renderPrintTemplate(document, input)
  const pdfResult = await renderPrintTemplatePdf(document, input)
  console.log(rawHtml, htmlResult.warnings, pdfResult.blob)
}
```

`parseToHtml/parseToPdfBlob` 不注入业务数据、不展开循环，但仍物化页面模板并解析文档变量。`renderPrintTemplate/renderPrintTemplatePdf` 执行完整展开并返回告警。便捷函数使用全局注册表，直接执行解析；实例隔离、Worker 和执行信息通过运行时提供。

## 配置说明

当前没有 `.env` 业务配置读取流程，配置由构建文件、运行时选项和 action 提供。

| 入口 | 配置项与默认值 |
| --- | --- |
| `vite.config.ts` | 相对资源基址、`dist/`、端口 `5188`、分包和开发工具 |
| `rendering` | `worker: false`、`workerTimeoutMs: 60000`，超时须为有限正数 |
| `store.config.configure(...)` | 更新渲染配置；关闭 Worker 时释放资源 |
| `PrintDesigner.ui` | `menuBar/toolBar/optionsBar/panels/infoBar`，默认全显示 |
| `settings` / `store.view.updateSettings` | 网格、参考线、页边距、吸附、页面排列与数据预览 |
| `PrintDesigner.storage` | 默认 `false`；适配器为同步 `get(): string \| null`、`set(json): void` |
| `createEditorContext.persistPreferences` | 默认 `false`；独立应用默认保留偏好持久化行为 |
| `PrintDesigner.presets` | `dataSources/pageTemplates`，生成数据/页面菜单预设命令 |
| `PrintDesigner.zIndex` | 实例浮层层级起点，由 `ctx.zIndex` 分配管理 |
| `HtmlParseOptions` | `title`，默认文档名称 |
| `PdfParseOptions` | `rasterPxPerMm`，旋转元素光栅密度，默认 `300 / 25.4` |
| 浏览器输出选项 | `container/signal/timeoutMs`，资源加载默认超时 60000ms |

视图默认网格间距 5mm、纵向排列；显示参考线/页边距/标尺，隐藏网格，关闭数据预览；元素/参考线/页边距吸附开启，网格吸附关闭，参考线未锁定。

组件自建初始文档时，`presets.dataSources` 作为初始数据源；已有 `initialDocument` 不被强行覆盖，预设仍可用菜单添加。页面模板预设命令导入模板并应用到活动页。

独立应用本地存储键：

| 键                               | 内容                |
| -------------------------------- | ------------------- |
| `print-studio:document`          | 自动保存的文档 JSON |
| `print-studio:panel-layout`      | 面板布局            |
| `print-studio:canvas-background` | 画布背景偏好        |
| `print-studio.locale`            | 语言选择            |

`locales/runtime.ts` 创建唯一 i18n 实例。`setupAppI18n` 安装、恢复语言并同步标题；`configureAppI18n` 配置本地/远端加载器、存储和错误回调，`setLocale` 负责加载、合并及回退。当前只有 `zh-CN` 翻译，可扩展加载机制不等于已经提供其他语言。这些配置属于源码入口，包主入口只导出 `trans`。

## 扩展架构

下列 `@/…` 示例面向仓库源码开发。包使用者通过公开导出、组件参数及 `ready` 上下文扩展。

### 插件、命令与快捷键

内置插件顺序见 `designer/plugins/builtins.ts`：错误处理 → 事件绑定 → 跟随布局 → 命令 → 面板 → 元素预览 → TDesign 表单 → 原生右键菜单守卫。相关能力组实现 `DesignerPlugin`，通过 `ctx.plugins.use(plugin)` 安装，`ctx.plugins.dispose(name)` 卸载。

```ts
import type { DesignerPlugin } from '@/designer/plugins/types'

export const alignPlugin: DesignerPlugin = {
  name: 'custom:align',
  setup(ctx) {
    const off = ctx.events.on('selection:changed', ({ nodes }) => {
      console.log('选中元素数', nodes.length)
    })
    const removeCommands = ctx.commands.registerScoped([
      {
        id: 'custom.alignLeft',
        title: '向左对齐',
        group: 'edit',
        order: 30,
        shortcut: 'Ctrl+Shift+L',
        enabled: () => ctx.getSelection().nodes.length > 0,
        run(context) {
          if (context.getSelection().nodes.length === 0) {
            return
          }
          context.store().element.align('left')
        },
      },
    ])
    return () => {
      removeCommands()
      off()
    }
  },
}
```

`group` 为 `file/edit/view/page/data/export`，`order` 控制顺序；无分组则不进顶部菜单。右键菜单条目也指向命令，但新增命令不会自动出现在所有右键位置。`registerScoped` 卸载时只清理自身仍持有的定义，恢复先前覆盖项。

`commands.execute` 返回 `Promise<boolean>`：未找到发 `command:unknown`，运行失败发 `command:error` 并返回 `false`，不继续抛运行异常。`enabled` 只控制菜单禁用态，不是执行权限检查，`run` 仍需业务守卫。

快捷键经过 `useCommandShortcuts` → `useKeyboardShortcuts`，底层使用 VueUse `useMagicKeys`。输入框、可编辑区和可见弹窗阻止全局命令分发；嵌入模式限制在实例根节点。局部菜单/弹窗/内联编辑使用键盘作用域，不另写穿透的全局 keydown 分支。

常用快捷键以 `commands/builtins.ts` 与元素定义为准：

| 快捷键 | 功能 |
| --- | --- |
| `V/H` | 选择/抓手 |
| `T/R/E/L/I/B/Q/G` | 文本/矩形/圆形/线条/图片/条形码/二维码/表格 |
| `Ctrl+Z`；`Ctrl+Shift+Z` 或 `Ctrl+Y` | 撤销；重做 |
| `Ctrl+C/X/V/D/A` | 复制/剪切/粘贴/创建副本/全选 |
| `Delete` 或 `Backspace`；`Escape` | 删除；取消当前交互/选择 |
| 方向键；`Shift+方向键` | 1mm；5mm 微移 |
| `Ctrl+[` / `Ctrl+]` | 下移/上移一层 |
| `Ctrl+=/-`；`Ctrl+0/1` | 缩放；适应窗口/1:1 |
| `Ctrl+O/S/P` | 打开 JSON/保存/打印 |
| `Ctrl+Alt+;` | 锁定/解锁参考线 |

空格/中键平移画布，Ctrl+滚轮围绕光标缩放；变换交互支持 Shift 约束，具体计算见 `interactions/`。

### 事件与异常

事件契约在 `core/events.ts`，总线使用 mitt。语义事件如 `selection:changed/element:added`，泛化动作如 `action:guide.add`。store 事件在 `designer/events/store-event-bindings.ts` 从状态和 `$onAction` 派生；拖拽由 `pointer-drag` 发出，命令生命周期由 `CommandRegistry` 发出，注册表变更也经绑定层通知。

新增事件先补类型，再在对应固定出口派生；新增领域子 store 须纳入聚合装配与订阅目录。`ctx.events.on` 返回解绑函数，必须清理，不在组件/store 直接 emit 或另建通信通道。

异常汇入 `ctx.errors`：契约错误抛 `Error`，用户需知道的失败抛 `DesignerException`，取消/未选中/表单校验使用守卫或就地提示。命令错误自动桥接，独立异步回调显式调用 `ctx.errors.capture(error, { source })`。新展示策略通过 `errors.addRule` 注册并保存移除函数；内置领域提示、静默中止与意外错误兜底，领域提示有 2 秒同文案限流。

### 新元素与能力钩子

参考 `elements/definitions/rect-element.ts`，通过 `defineElement` 声明：

| 契约 | 用途 |
| --- | --- |
| `type/label/icon/order/shortcut/defaultSize/createProps` | 工具、名称、默认实例与属性 |
| `inspectorSections/transformFields` | 属性字段和额外变换字段 |
| `toHtml/toPdf` | HTML 内部片段和无旋转 PDF 绘制 |
| `normalizeProps` | 创建/反序列化时的幂等迁移 |
| `getMinSize/measureSize` | 交互下限与内容自适应 |
| `resolveBindings` | 元素专属结构化绑定 |
| `paginate` | 按可用内容区切块，返回 `props/height/y` 或 `null` |
| `pointBased` | 点集创建、命中测试与旧定界框迁移 |
| `inlineEditable/fileDrop` | 内联编辑与文件拖入 |
| `previewComponent` | 可选设计器预览 |

新内置定义加入 `elements/index.ts` 的 `builtinElements`。纯定义不导入 Vue 预览，预览在 `designer/plugins/element-previews.ts` 装配。宿主自定义元素通过实例 `elements` 选项传入，设计器侧提供预览，独立运行时侧提供纯输出定义；两个实例都必须注册，设计器注册不会自动同步到另一个打印实例。

`toHtml` 只返回内部内容，定位、层级、不透明度和旋转由解析器处理；片段须满足 XHTML 闭合/属性引号要求，旋转 PDF 会通过 SVG `foreignObject` 使用它。用户文本复用 `core/render/html.ts` 转义。`toPdf` 使用 `ctx.draw` 原语或 `ctx.pdf`，单位为 mm。

点驱动元素声明 `createPoints` 与可选 `hitTest/migrateRect`，复用顶点手柄和通用变换；不在流程中增加元素类型分支。`createElement(type, overrides, elements?)` 支持实例注册表，自定义元素创建时应传入它。

### 新解析器

实现 `parser/types.ts` 契约：

```ts
import type { PrintDocument } from '@/core/types'

interface DocumentParser<TOutput, TOptions = Record<string, never>> {
  id: string
  label: string
  parse(document: PrintDocument, options?: TOptions): Promise<TOutput>
}
```

通过实例 `parsers` 选项或目标注册表注册，直接替换 ID 先注销。其他格式通过 `parsers.get(...).parse(...)` 调用，并自行添加导出命令；现有 `toHTML/toPDF` 固定使用 `html/pdf`。解析器应消费准备好的文档，需要数据/分页时复用预处理管线，不依赖设计器或 Vue 组件。

### 其他扩展点

- 面板：`ctx.store().panel.register({ id, title, icon, component })` 返回注销函数，参考内置 `panelsPlugin`。
- 布局：`ctx.store().layout.register(id, rule)` 返回移除函数，规则计算 `ElementLayoutPatch[]`，由布局编排应用；跟随布局通过此机制接入历史。
- 表单：`components/s-form` 提供控件/布局注册表；`registerInspectorControl` 将字段适配到表单项。新增类型需扩展类型接口、注册控件和适配器并负责卸载，参考 `tdesign-forms.ts`。
- 文档变量：`documentVariableRegistry.register(definition)` 注册名称、类型、标签与求值函数，返回移除函数，新增变量影响 Worker 判定。
- 纸张/字体：列表位于 `core/types.ts` 的 `PAGE_PRESETS` 和 `core/render/text-layout.ts` 的 `FONT_FAMILIES`；添加字体名称不等于嵌入字体文件。

## 开发规范与验证

先阅读 [AGENTS.md](AGENTS.md)、[架构约束](.agents/architecture.md)、[编码规则](.agents/coding-rules.md)、[扩展指南](.agents/extension-guide.md) 和 [术语目录](.agents/glossary.md)。README 说明实现，约束细则以这些文件为准。

- 修改前检查架构、相似能力和扩展点，以最小合理改动复用机制。
- 保持核心/解析器依赖边界，元素差异通过能力契约实现。
- 全局状态由聚合 store 管理，组件通过命名空间 action 修改；文档与历史唯一。
- 不绕过事件、命令、插件及错误出口，连续操作注意历史提交和清理。
- TypeScript 严格类型，禁止 `as any`、折叠语句、嵌套三元及箭头函数隐式返回对象。
- Vue 按 script/template/style 排列，业务函数使用 `function`，CSS 自定义类遵循 BEM；文案集中到翻译 JSON，响应式使用 `trans`。
- 除非用户明确要求，不新增或修改文档。

提交前必须通过：

```bash
pnpm build
```

根据修改范围选择测试与检查：

```bash
pnpm test -- src/core/__tests__/document-expand.test.ts
pnpm test -- src/designer/__tests__/embedded-designer.test.ts
pnpm test -- src/parser/__tests__/render-runtime.test.ts
pnpm exec prettier --check README.md
```

测试覆盖模型/几何/数据/分页、表格、运行时、实例隔离、交互、扩展契约、国际化和通用组件。`scripts/verify-*.mjs` 为浏览器验证脚本，其 Playwright 依赖、Edge 通道和服务地址见脚本；Playwright 不在根依赖中，这些不是免配置的 `pnpm test` 步骤。

涉及事件流时启动 dev，在控制台注册监听、执行实际操作后解绑：

```js
const off = window.__designer.events.on('*', console.log)
off()
```

独立应用仅 dev 自动暴露 `window.__designer`；嵌入示例在 `ready` 中显式赋值。可通过 `ctx.commands.list()/ctx.plugins.list()/ctx.elements.list()` 检查装配，查看 `ctx.store().rendering.lastExecution` 排查后端选择。

## 输出边界与排查

| 现象/需求 | 当前实现与定位方式 |
| --- | --- |
| 混合纸张尺寸 | HTML 只有一条 `@page size`，取第一页；容器各用自身尺寸。PDF 每页分别设置尺寸 |
| PDF 文字选择 | 纯拉丁且非 CJK 字体走内置矢量路径，可选中；其他字符或 CJK 字体走 Canvas 光栅路径 |
| PDF 清晰度 | `rasterPxPerMm` 控制旋转元素路径；`PdfDraw` 文本光栅自身使用 300dpi 常量，不全由解析器选项控制 |
| 旋转元素异常 | `foreignObject` 解码/跨域画布失败可能回退无旋转绘制，检查控制台与资源可用性 |
| 输出缺少元素 | 隐藏/未知类型跳过；HTML/PDF 单元素失败会控制台告警并局部降级，不保证都进入结果 `warnings` |
| 页面无色背景 | 输出通过 `resolvePageBackground` 归一化，核对页面/模板背景 |
| 图片未加载 | iframe 等待解码与字体就绪；失败图片替换为提示占位并收集告警，资源超时则失败 |
| 服务器直接调用 | 数据与文档层可复用，但测量、条码/二维码、图片和 PDF 等路径依赖 DOM/Canvas，不是完整无头服务端方案 |
| 绑定输出为空 | 核对输入顶层键、数组路径、列相对绑定与 `warnings`，确认调用带输入的入口 |
| 跨页签字位置错误 | 跟随最终内容须配置跟随区块，固定静态元素不会自动跟随 |
| 未进入 Worker | 检查配置和 `execution.reason`，自定义能力与 DOM 测量会改变后端选择 |
| 保存后仍为脏 | 可能保存期间继续编辑；基线只更新到成功快照，自动存储不清业务脏状态 |

打印最终由浏览器和系统对话框完成。静默打印、打印机直连协议或其他输出格式需通过现有解析器和命令扩展点接入。
