# 项目扩展开发指南

本文面向在现有项目中开发新能力的开发者，覆盖菜单、工具、工具选项栏、属性面板、浮窗、横幅、面板、元素、元素设置、命令、快捷键与联动。示例中的 `@/` 指向仓库的 `../src`；示例文件名表示建议新增的位置，不代表仓库已经存在这些模块。

开发约束以 [架构约束](../docs/architecture.md)、[编码规则](../docs/coding-rules.md)、[扩展指南](../docs/extension-guide.md)、[术语目录](../docs/glossary.md) 为准。接入、文档模型与构建说明见 [README](../README.md)。本文描述当前实现，并明确区分已有注册能力和需要扩展源码的区域。

## 目录

- [1. 扩展入口与边界](#1-扩展入口与边界)
- [2. 插件与编辑器上下文](#2-插件与编辑器上下文)
- [3. 命令、菜单与菜单联动](#3-命令菜单与菜单联动)
- [4. 快捷键与键盘作用域](#4-快捷键与键盘作用域)
- [5. 工具与工具选项栏](#5-工具与工具选项栏)
- [6. 属性面板与元素设置](#6-属性面板与元素设置)
- [7. 自定义表单控件](#7-自定义表单控件)
- [8. 添加面板与浮动面板](#8-添加面板与浮动面板)
- [9. 添加弹窗、浮层与横幅](#9-添加弹窗浮层与横幅)
- [10. 添加元素与预览组件](#10-添加元素与预览组件)
- [11. 元素联动与布局规则](#11-元素联动与布局规则)
- [12. 状态、事件与历史](#12-状态事件与历史)
- [13. 数据绑定、解析器与打印输出](#13-数据绑定解析器与打印输出)
- [14. 异常、国际化与资源清理](#14-异常国际化与资源清理)
- [15. 验证与问题定位](#15-验证与问题定位)

## 1. 扩展入口与边界

### 1.1 先确定扩展属于哪一层

| 层 / 目录 | 职责 | 扩展时的边界 |
| --- | --- | --- |
| `../src/core` | 模型、契约、几何、绑定、布局、元素注册表 | 保持框架无关，禁止引入 designer 或 Vue 组件 |
| `../src/elements/definitions` | 元素默认值、能力钩子、属性 Schema、输出 | 内置定义不导入 Vue 预览组件 |
| `../src/elements/previews` | 设计时的 Vue 图形预览 | 只负责图形、样式和几何命中区域 |
| `../src/designer` | 编辑状态、交互、插件、命令、界面 | 通过上下文、命名空间 action、事件与注册表协作 |
| `../src/parser` | HTML、PDF 等文档转换 | 可脱离设计器运行，禁止依赖 designer 或 Vue 组件 |
| `../src/runtime` | 实例注册表、渲染和浏览器输出编排 | 自定义能力要进入实际使用的实例 |
| `../src/components` | 通用表单、弹窗、浮层、异常边界 | 通用组件不得依赖设计器上下文 |

### 1.2 需求到扩展点的映射

| 需求 | 首选入口 | 是否只注册即可 |
| --- | --- | --- |
| 在现有顶部菜单中增加条目 | `ctx.commands.registerScoped()`，配置 `group/order` | 是 |
| 修改菜单标题、图标、禁用或勾选态 | 命令的 `label/icon/enabled/checked` | 是 |
| 同一命令生成多个带参条目 | 命令的 `menuItems` | 是 |
| 新增顶部菜单分组 | `commands/types.ts`、`designer-shell.vue` 的分组声明 | 否，当前分组是固定联合类型和列表 |
| 在某处右键菜单增加条目 | 该位置的菜单构建函数 + `commandMenuItems()` | 否，右键位置显式选择命令 |
| 添加元素创建工具 | 注册 `ElementDefinition` | 是，自动生成工具切换命令 |
| 添加全新的交互工具模式 | `tools.ts`、视图状态与交互分发 | 否，当前工具种类固定 |
| 添加工具选项栏按钮 | `components/bars/options-bar.vue` + 命令 | 否，当前无选项栏注册表 |
| 添加元素属性、元素设置字段 | `inspectorSections/transformFields` | 是，复用两处界面 |
| 添加新的字段控件类型 | 字段类型 + s-form 注册 + inspector 适配 | 是，需完成类型与运行时两层注册 |
| 添加可停靠、可浮动面板 | `ctx.store().panel.register()` | 是 |
| 添加独立业务弹窗或横幅 | UI 状态 + 组件 + shell / stage 装配 | 否，当前无通用弹窗或横幅注册表 |
| 添加元素随动、尺寸关联 | `ctx.store().layout.register()` | 是，规则返回节点补丁 |
| 添加输出格式 | `DocumentParser` + 解析器注册 + 导出命令 | 是，但不会自动生成导出入口 |

“控制栏”按当前术语称为右侧**属性面板**；画布上方的操作区域称为**工具选项栏**。开发前先确认目标区域，避免在两处重复实现。

## 2. 插件与编辑器上下文

### 2.1 获取正确的实例

`EditorContext` 是扩展的运行时入口，定义在 `../src/designer/context/editor-context.ts`。

| API                          | 用途                                |
| ---------------------------- | ----------------------------------- |
| `ctx.store()`                | 获取该编辑器的聚合 store            |
| `ctx.getSelection()`         | 获取当前 `ids/nodes/primary/bounds` |
| `ctx.commands`               | 注册、覆盖、查询和执行命令          |
| `ctx.events`                 | 监听状态、动作和命令生命周期        |
| `ctx.elements / ctx.parsers` | 当前实例的元素 / 解析器注册表       |
| `ctx.plugins`                | 安装、查询、卸载插件                |
| `ctx.errors`                 | 统一异常出口                        |
| `ctx.zIndex`                 | 实例的层级管理服务                  |

Vue 设计器组件通过 `useEditorContext()` 获取注入的上下文；插件使用 `setup(ctx)` 参数。读取选区时在 computed、事件回调或命令执行时重新读取；`getSelection()` 返回的是当前快照，提前保存的 `ids` 数组不会随选择自动替换。

仓库应用通过 `installDesigner(app, options)` 装配上下文和内置插件。嵌入式 `<PrintDesigner>` 会创建独立上下文，安装 `plugins` 参数中的插件，并在 `ready` 事件中传出上下文，卸载时释放实例。

```vue
<script setup lang="ts">
import { PrintDesigner } from 'print-studio/vue'

import { selectionPlugin } from './selection-plugin'
</script>

<template>
  <print-designer :plugins="[selectionPlugin]" />
</template>
```

上例面向包使用者。包公开边界是 `print-studio`、`print-studio/vue`、`print-studio/core` 和样式入口；`useEditorContext`、菜单适配器、内部面板等并非全部公开导出。后文 `@/` 示例用于源码开发，不应直接改写成未导出的包子路径。包内 `DesignerPlugin`、`EditorContext` 类型可从 `print-studio/vue` 导入。

`plugins` 等初始化参数不是热更新注册接口。运行时变更使用取得的 `ctx.plugins.use()` / `dispose()`，不要假定替换 props 数组会重新安装插件。多实例场景始终使用目标上下文，不从全局单例取得另一实例的状态。

### 2.2 最小完整插件：命令 + 菜单 + 快捷键 + 监听

以下示例复用现有对齐动作。新增的 `designer.dev.*` 文案键需先在各语言的翻译 JSON 中添加；文档示例不附带新增翻译文件。

```ts
import type { DesignerPlugin } from '@/designer/plugins/types'

import { trans } from '@/locales/runtime'

export const selectionPlugin: DesignerPlugin = {
  name: 'custom:selection',
  setup(ctx) {
    const offSelection = ctx.events.on('selection:changed', ({ ids }) => {
      console.debug('selection:changed', ids)
    })
    const removeCommands = ctx.commands.registerScoped([
      {
        id: 'custom.alignLeft',
        group: 'edit',
        order: 35,
        shortcut: 'Ctrl+Shift+L',
        get title() {
          return trans('designer.dev.alignLeft')
        },
        enabled() {
          return ctx.getSelection().nodes.some((node) => !node.locked)
        },
        run(context) {
          if (!context.getSelection().nodes.some((node) => !node.locked)) {
            return
          }

          context.store().element.align('left')
        },
      },
    ])

    return () => {
      removeCommands()
      offSelection()
    }
  },
}
```

安装使用 `ctx.plugins.use(selectionPlugin)`，卸载使用 `ctx.plugins.dispose('custom:selection')`。仓库内置能力的安装位置是 `../src/designer/plugins/builtins.ts`；业务专属插件优先由业务入口安装。

同名插件重复安装会跳过，不会执行替换。需要替换时先卸载再安装。`setup` 是同步安装钩子；异步业务通过命令或可清理的任务执行。插件管理器不会替插件自动回滚安装到一半的资源，复杂安装应自行处理失败清理。

## 3. 命令、菜单与菜单联动

### 3.1 命令是行为入口

命令契约在 `../src/designer/commands/types.ts`，实现参考 `builtins.ts`。菜单、右键菜单和快捷键都指向命令；按钮复用同一行为时也执行同一命令。

```ts
await ctx.commands.execute('custom.alignLeft')
await ctx.commands.execute('element.openSettings')
```

`execute(id, ...args)` 返回 `Promise<boolean>`：成功运行返回 `true`；未注册时发出 `command:unknown` 并返回 `false`；执行体异常发出 `command:error`，自动汇入错误处理，返回 `false`。返回 `true` 表示执行体正常结束，也包括业务守卫提前结束，不等于一定修改了文档。

### 3.2 顶部菜单与动态状态

| 命令字段 | 行为 |
| --- | --- |
| `group` | `file/edit/view/page/data/export`；省略则不进入顶部菜单 |
| `order` | 组内升序，缺省 100；同序按命令 ID |
| `title` | 默认标题；国际化使用 getter |
| `label(...args)` | 根据当前状态或参数计算显示标题 |
| `icon` | 图标名或接收参数的函数，名称见 `../src/designer/ui/icons.ts` |
| `enabled(...args)` | 返回 `false` 时菜单禁用 |
| `checked(...args)` | 菜单勾选态 |
| `dividerBefore/danger/help` | 分隔线、危险操作样式、帮助文案 |
| `menuItems()` | 返回多条展示项，每项可带 `args/label/icon/help` |

菜单在 computed 中读取这些回调，因此回调直接读取响应式 store 即可联动，不需要监听选区后再手动修改菜单数组。`enabled` 只影响菜单展示，**不会阻止 `execute()` 或快捷键执行**；真正的业务限制写在 `run()` 内。

以下命令将菜单勾选态与网格设置联动，注册方式与第 2 节相同：

```ts
const removeGridCommand = ctx.commands.registerScoped([
  {
    id: 'custom.toggleGrid',
    group: 'view',
    order: 90,
    get title() {
      return trans('designer.dev.showGrid')
    },
    checked() {
      return ctx.store().view.settings.showGrid
    },
    run(context) {
      const view = context.store().view
      view.updateSettings({ showGrid: !view.settings.showGrid })
    },
  },
])
```

插件卸载时调用 `removeGridCommand()`。状态修改使用 `view.updateSettings`，不要写 `view.settings.showGrid = ...`。

带参菜单适合“一条命令，多个对象”：`menuItems()` 为每个对象返回 `{ label, args: [objectId] }`，执行体校验 `unknown` 参数，再调用对应 action。菜单项的 `enabled/checked/label/icon` 会收到该项的 `args`；快捷键不会自动选择某个菜单项的参数，需要命令自行定义缺省目标。动态项目为空数组时不显示条目。

新增顶级菜单分组还需扩展 `CommandGroup`、`COMMAND_GROUP_LABELS`、shell 的 `MENU_GROUP_ORDER` 和 `MENU_GROUP_ICONS`，并添加翻译。当前不能仅声明一个任意 `group` 字符串完成此事。

### 3.3 右键菜单

右键菜单在触发位置显式构建，并非按顶部 `group` 自动加入：

| 触发位置   | 源码入口                                             |
| ---------- | ---------------------------------------------------- |
| 元素       | `../src/designer/components/stage/element-renderer.vue` |
| 页面空白处 | `../src/designer/components/stage/page-view.vue`        |
| 画布背景   | `../src/designer/components/stage/canvas-stage.vue`     |
| 图层       | `../src/designer/components/panels/layers-panel.vue`    |
| 参考线     | `../src/designer/components/stage/guides-layer.vue`     |

在对应菜单构建函数中增加命令 ID，复用适配器：

```ts
import { commandMenuItems } from '@/designer/commands/menu-adapter'

const items = commandMenuItems(
  ctx.commands,
  ['custom.alignLeft', 'element.openSettings'],
  (id, ...args) => {
    void ctx.commands.execute(id, ...args)
  },
)
```

需要传参时，清单项可写成 `{ id: 'custom.inspect', args: [node.id] }`。缺失命令会被跳过。沿用触发点已有的选区更新和 `store.ui.openContextMenu(clientX, clientY, items)` 流程，不在菜单 `action` 中直接修改文档。

右键条目是在打开菜单时生成的状态快照；顶部菜单依靠 computed 重算。若需求要求右键菜单打开期间持续更新，需要在对应构建流程增加响应式重算，不能假定现有快照会自动更新。

### 3.4 覆盖内置命令

同 ID 注册会替换整条命令定义，未提供的 `shortcut/group/enabled` 等字段不会自动继承。需要保留元信息时先读取原定义，明确继承后覆盖行为。插件优先使用 `registerScoped()`：卸载时仅回收仍由本次安装持有的定义，并恢复安装前的命令，避免删除后续插件的覆盖项。

## 4. 快捷键与键盘作用域

全局命令只需声明 `shortcut: 'Ctrl+Shift+L'`，或 `shortcut: ['Ctrl+Shift+Z', 'Ctrl+Y']`。执行路径为：

```text
designer-shell → useCommandShortcuts → useKeyboardShortcuts
               → VueUse useMagicKeys → commands.execute
```

相同快捷键冲突时命令清单中先注册者优先。添加前检查 `commands/builtins.ts` 和元素定义中的快捷键；不要通过新增组件级 `keydown` 分支争夺按键。

- 输入框、可编辑区、可见弹窗会阻止全局命令分发；嵌入式实例还受根节点范围约束。
- `preventDefault` 默认开启；需要保留浏览器默认行为时按命令语义显式配置，参考内置复制、粘贴和工具命令。
- 工具切换、空格平移及全局守卫集中在 `useCommandShortcuts` 中。
- 快捷键执行时会把 `KeyboardEvent` 作为参数传入命令；兼容菜单与快捷键的带参命令应校验参数类型，不把任意第一个参数当作业务 ID。
- 弹窗 Escape、菜单关闭、内联编辑等局部行为复用 `../src/composables/use-keyboard-shortcuts.ts`，声明目标与 `enabled` 条件，防止局部按键穿透到全局命令。
- 局部浮层可结合 `useZIndex` 的 `isTop` 限制为最上层响应。通用组件使用本地回调，不获取设计器上下文。

## 5. 工具与工具选项栏

### 5.1 添加元素创建工具

`../src/designer/tools.ts` 的 `buildToolList(ctx.elements)` 将选择、抓手与所有元素定义组合为工具清单。内置命令插件生成 `tool.use.<tool.id>`，元素注册表变更通过 `elements:changed` 同步命令。

例如注册 `type: 'brandBox'` 后，工具 ID 为 `element:brandBox`，切换命令为 `tool.use.element:brandBox`。工具栏按元素定义的 `order` 排序，展示 `icon/label`，快捷键来自元素定义的 `shortcut`。通常不需要修改 `tool-bar.vue`。

### 5.2 添加全新工具模式

当前 `ToolItem.kind` 仅有 `select/hand/element`。只注册一个携带 `tool` 字段的命令，不会自动在工具栏出现，因为工具栏仍通过 `buildToolList()` 取清单。新建测量、钢笔等不同交互模式时：

1. 检查能否用已有元素能力表达，例如线段或路径优先考虑 `pointBased`。
2. 确需新模式时，扩展工具契约和 `buildToolList`，明确 `store.view.activeTool` 的 ID。
3. 在 `../src/designer/interactions` 和 stage 的分发处增加该模式的交互策略，复用 `core/pointer-drag.ts`；同步检查元素命中、选择和空格临时平移。
4. 通过工具切换命令设置模式，检查 Escape、工具切换、卸载、文档加载时的中止清理。
5. 在工具选项栏补充模式专属展示。

若以后存在多种外部工具扩展需求，可先抽象工具注册表并让工具栏、快捷键与交互分发共同消费；当前没有这样的通用注册 API。

### 5.3 添加工具选项栏功能

入口是 `../src/designer/components/bars/options-bar.vue`。该组件当前直接组织对齐、分布、吸附、数据预览等功能，没有可供插件注册按钮的槽位或注册表。

新增一次性操作时先注册命令，再在该组件的 action 配置或模板中增加按钮，点击调用 `commands.execute()`。持久化编辑由命令调用领域 action；视图开关使用 `view.updateSettings()`；撤销、重做继续复用历史命令。

新增选项必须检查所在工具模式、禁用条件、窄宽度和右侧撤销/重做区域。若配置需在多个区域共用，提取共用配置或组件；若确有多插件注入需求，再扩展统一的选项贡献契约，不为每个按钮增加一套旁路通信。

## 6. 属性面板与元素设置

### 6.1 一份 Schema，两处展示

类型专属字段放在 `ElementDefinition.inspectorSections`，变换字段由 `../src/designer/components/panels/transform-fields.ts` 的 `transformFieldsFor()` 统一选择。声明 `transformFields` 会替换该元素的整组默认变换字段，需要保留的字段也须包含在返回清单中。

```text
ElementDefinition.inspectorSections
  ├─ control-panel.vue → getPanelInspectorSections → inspector-field.vue
  └─ element-dialog.vue → 按 tab 分组 → inspector-field.vue
       → inspector-schema → designer-form / s-form → 字段控件
```

新增字段时不要分别修改属性面板和元素设置。属性面板中无选中、多选和单选分支各有职责；当前类型专属字段用于单选，多选不会自动获得相同字段编辑能力。

### 6.2 字段定义示例

以下字段片段可以加入某元素定义；同步在该元素的 `createProps()` 提供 `outline.enabled/width` 默认值，并在预览及输出中消费这些属性。

```ts
import type { InspectorSection } from '@/core/types'

import { trans } from '@/locales/runtime'

export const outlineSections: InspectorSection[] = [
  {
    get title() {
      return trans('designer.dev.outlineSection')
    },
    get tab() {
      return trans('designer.dev.appearanceTab')
    },
    fields: [
      {
        key: 'outline.enabled',
        type: 'boolean',
        get label() {
          return trans('designer.dev.outlineEnabled')
        },
      },
      {
        key: 'outline.width',
        type: 'number',
        min: 0,
        max: 10,
        step: 0.1,
        unit: 'mm',
        get label() {
          return trans('designer.dev.outlineWidth')
        },
        showIf(props) {
          const outline = props.outline
          return (
            typeof outline === 'object' &&
            outline !== null &&
            'enabled' in outline &&
            outline.enabled === true
          )
        },
      },
    ],
  },
]
```

字段 `key` 默认相对于 `node.props`，支持点路径。写入由 `writePropsPatch()` 构造根属性补丁，再交给 `element.updateProps()`，不直接修改嵌套对象。`updateProps` 是浅合并，绕过字段组件手写嵌套更新时也应复用这个函数。

### 6.3 面板与弹窗的展示差异

| 字段 / 能力 | 属性面板 | 元素设置 |
| --- | --- | --- |
| `InspectorSection.title` | 分区标题 | 分区标题 |
| `section.tab` | 保持平铺 | 相同 tab 的区块合并；未填时用 section.title |
| `section.advanced / field.advanced` | 隐藏高级项，字段值优先于区块值 | 仍然展示 |
| `field.showIf(props)` | 依当前属性决定显隐 | 同样生效 |
| `field.value.get/set` | 自定义读值 / 返回节点补丁 | 共用同一逻辑 |
| `bindable/binding` | 数据绑定入口 | 共用同一逻辑 |
| `feedback(node, previousNode?)` | 字段错误、帮助与信息反馈 | 共用同一逻辑 |

已有字段类型包含 `boolean/color/image/number/select/string/textarea/table/tableBorders/tableDataPreview`。`options/min/max/step/unit/placeholder/controlProps` 等契约见 `../src/core/types.ts`。

`value.set(node, value)` 应返回 `Partial<ElementNode>`，不得原地修改节点；返回 `props` 时应保留仍需存在的其他属性。几何字段复用共享变换定义，特别是点驱动元素的长度、旋转，不自行把字段映射为普通矩形宽高或 `node.rotation`。

### 6.4 打开设置与提交历史

现有设置入口执行 `element.openSettings`。弹窗跟随主选中元素，在选中元素消失时关闭。它是**即时编辑**，关闭按钮只关闭窗口，没有一份等待“确定”才应用的文档副本。

`inspector-field.vue` 在输入阶段使用 `{ transient: true }` 写入；控件 blur/change/commit 结束时触发 `store.history.commit()`。新增控件必须正确发出提交信号，避免每次输入产生一条历史或修改永远未提交。

复合控件可通过 `useInspectorLayout()` 区分 `panel/wide`。元素设置已提供 `wide`，默认是 `panel`；用这一机制调整布局，不判断父组件名称或 DOM 宽度来识别业务位置。

## 7. 自定义表单控件

新增结构化控件时，参考 `../src/designer/plugins/tdesign-forms.ts`，同时完成三层接入：

1. Vue 控件实现 `modelValue`、`update:modelValue`，按需要提供 `commit` 事件；输入值通过模型回传，控件本身不另存全局文档。
2. 通过 `registerSFormComponent(name, component)` 注册控件，并通过声明合并扩展 `SFormComponentRegistry`，保证 Schema 的 props 类型提示。
3. 扩展 `InspectorFieldTypeRegistry`，通过 `registerInspectorControl()` 把元素字段映射到 s-form 控件。

下面是注册桥接片段，假定已经实现 `SpacingField.vue`：

```ts
import SpacingField from '@/designer/components/fields/spacing-field.vue'
import { registerInspectorControl } from '@/designer/components/forms/inspector-schema'

declare module '@/core/types' {
  interface InspectorFieldTypeRegistry {
    spacing: true
  }
}

declare module '@/components/s-form/types' {
  interface SFormComponentRegistry {
    spacingField: typeof SpacingField
  }
}

const removeInspectorControl = registerInspectorControl(
  'spacing',
  (field, commit) => {
    return {
      field: 'value',
      type: 'spacingField',
      props: { ...field.controlProps, onCommit: commit },
    }
  },
)
```

插件中还需导入并调用 `registerSFormComponent('spacingField', SpacingField)`；`removeInspectorControl()` 只负责适配器，不会注销 s-form 控件。

s-form 控件、布局和 inspector 适配器目前是模块级共享注册表，不是每个编辑器的独立注册表。多实例插件应参考内置表单插件的引用计数和所有权检查：首次安装注册，最后一次释放时恢复旧控件或注销，不能一个实例卸载就删除另一个实例正在使用的控件。

`registerInspectorControl()` 返回可恢复之前定义的清理函数；`registerSFormComponent()` 返回 `void`，清理时需结合 `getSFormComponent()`、`unregisterSFormComponent()` 自行检查和恢复。自定义表单布局则使用 `registerSFormLayout()`，并配套扩展 `SFormLayoutRegistry`。

## 8. 添加面板与浮动面板

### 8.1 注册面板

面板契约位于 `../src/designer/stores/panel-store.ts`：`id`、`title: () => string`、`icon`、`component`。注册后进入现有停靠系统，支持标签组合、分栏、折叠和浮动。

```ts
import type { DesignerPlugin } from '@/designer/plugins/types'

import SelectionSummaryPanel from '@/designer/components/panels/selection-summary-panel.vue'
import { trans } from '@/locales/runtime'

export const selectionPanelPlugin: DesignerPlugin = {
  name: 'custom:selection-panel',
  setup(ctx) {
    return ctx.store().panel.register({
      id: 'selectionSummary',
      icon: 'layers',
      title() {
        return trans('designer.dev.selectionSummary')
      },
      component: SelectionSummaryPanel,
    })
  },
}
```

示例面板内容：

```vue
<script setup lang="ts">
import { computed } from 'vue'

import { useEditorContext } from '@/designer/context/editor-context'
import PanelFrame from '@/designer/ui/panel-frame.vue'
import { trans } from '@/locales/runtime'

const ctx = useEditorContext()
const selectedCount = computed(() => ctx.getSelection().ids.length)
</script>

<template>
  <panel-frame
    panel-id="selectionSummary"
    :title="trans('designer.dev.selectionSummary')"
  >
    <div class="selection-summary__content">
      {{ trans('designer.dev.selectedCount', { count: selectedCount }) }}
    </div>
  </panel-frame>
</template>

<style scoped>
.selection-summary__content {
  padding: 12px;
}
</style>
```

面板通过 `PanelFrame` 复用现有外观和操作入口，ID 与注册 ID 一致；容器管理拖拽与尺寸。若面板修改文档，继续执行命令或领域 action，不创建自己的文档和历史副本。

### 8.2 通过已有面板机制浮动

面板注册时自动加入布局；需要默认浮动时，先从 `panel.layout.columns` 找到包含该面板的列和分组，再调用：

```ts
panel.movePanels(
  { columnId: column.id, groupId: group.id, panelId: 'selectionSummary' },
  { placement: 'float', x: 160, y: 120 },
)
```

这是在已取得 `panel/column/group` 后的片段。不要直接写 `column.floating/x/y`。停靠和浮动都走 `panel` action，沿用现有布局约束和清理机制。

布局与可用面板定义分开保存；注销函数会恢复旧定义或删除当前定义，不承诺删除布局中的面板 ID。这有利于重新安装时复用布局。恢复默认布局使用 `panel.resetLayout()` 或命令 `view.resetPanels`，该操作会重排全部已注册面板。

## 9. 添加弹窗、浮层与横幅

### 9.1 先选择现有容器

| 场景 | 推荐复用 |
| --- | --- |
| 可长期显示、拖动和停靠的工具窗 | 面板注册与浮动面板 |
| 单元素属性编辑 | 现有 `element.openSettings` + 元素 Schema |
| 业务表单或确认流程 | `../src/components/base-dialog` 的 `BaseDialog` |
| 下拉选择、气泡等瞬时浮层 | `../src/components/popup-layer` 的层级和容器适配 |
| 模板编辑等持续模式提示 | stage 内的横幅组件，参考 `template-editing-banner.vue` |
| 短暂操作反馈 | `store.ui.toast(text, kind)` |

### 9.2 新增全局业务弹窗

当前弹窗通过 `store.ui.activeDialog` 和 shell 中静态挂载的组件管理，没有 `ctx.dialogs.register()` API。源码扩展步骤：

1. 在 `../src/designer/stores/types.ts` 的 `DialogState` 中增加名称与所需目标 ID；同步 `src/core/events.ts` 中的 `DesignerDialogName/DesignerDialogState`，保持 `dialog:opened` 契约一致。
2. 新增弹窗组件，使用 `useEditorContext()`、`BaseDialog`；可见条件读取 `activeDialog.name`，关闭走 `ui.closeDialog()`。
3. 注册打开命令，由命令校验目标，再调用 `ui.openDialog(...)`。菜单和按钮执行该命令。
4. 在 `designer-shell.vue` 的弹窗区域挂载组件。
5. 检查目标删除、切换文档、取消和卸载；如维护本地表单草稿，明确取消是否丢弃，确认时通过 action 一次应用。

新增弹窗类型并不意味着必须新增语义事件，现有 `dialog:opened/closed` 通常足够。若新状态字段参与类型化事件，检查事件绑定层的映射。

### 9.3 层级、容器和键盘

不要硬编码超大 `z-index`。复用 `BaseDialog`、`useZIndex`、`usePopupLayer` / `with-popup-layer` 的现有层级机制。嵌入设计器通过 `PopupContainerKey` 提供实例根节点，新增浮层应沿用该挂载容器，避免挂到另一个编辑器或宿主的错误层级。

自定义浮层需检查 Escape 只关闭最上层、遮罩与焦点行为、滚动容器裁剪、拖动边界和卸载清理。标准弹窗优先直接复用已有组件。

### 9.4 新增横幅

参考 `../src/designer/components/stage/template-editing-banner.vue` 及 `canvas-stage.vue` 中的装配。横幅一般根据 store 中的模式状态 computed 显隐；在 shell 放置影响整个工作区的提示，在 stage 放置画布相关提示，退出或操作按钮执行命令。

当前没有通用 banner 注册表，也没有供插件任意注入组件的 shell slot。新增横幅需要明确组件挂载点；跨区域共享的开关进入聚合 store 的相应子域，本地展开动画等纯展示状态可留在组件中。如果开始支持多种插件贡献横幅，再统一定义贡献契约和渲染入口。

## 10. 添加元素与预览组件

### 10.1 完整元素包含哪些部分

| 部分       | 必要内容                                           |
| ---------- | -------------------------------------------------- |
| 身份与工具 | 唯一 `type`、`label/icon/order`、可选 `shortcut`   |
| 默认实例   | `defaultSize`，每次返回新对象的 `createProps()`    |
| 编辑字段   | `inspectorSections`，可选 `transformFields`        |
| 设计时图形 | 可选 `previewComponent`，在设计器层装配            |
| 打印输出   | `toHtml()` 和 `toPdf()`                            |
| 可选能力   | 归一化、测量、分页、绑定、内联编辑、拖入、点几何等 |

### 10.2 先复用已有定义

若新元素只是现有元素的一种业务默认配置，可复用现有定义，避免重写图形、属性和输出。例如增加一个默认带底色的矩形工具：

```ts
import { defineElement } from '@/core/element-registry'
import { rectElement } from '@/elements/definitions/rect-element'
import { trans } from '@/locales/runtime'

export const brandBoxElement = defineElement({
  ...rectElement,
  type: 'brandBox',
  order: 25,
  shortcut: undefined,
  get label() {
    return trans('designer.dev.brandBox')
  },
  createProps() {
    return {
      ...rectElement.createProps(),
      fill: '#dbeafe',
      radius: 2,
    }
  },
})
```

此处继承矩形 Schema、HTML、PDF 和几何能力，并去掉继承的 `R` 快捷键，避免与原矩形冲突。纯定义仍不导入 Vue。

设计器侧另行装配预览：

```ts
import { brandBoxElement } from '@/elements/definitions/brand-box-element'
import RectPreview from '@/elements/previews/rect-preview.vue'

export const brandBoxDesignerElement = {
  ...brandBoxElement,
  previewComponent: RectPreview,
}
```

嵌入式设计器通过 `elements: [brandBoxDesignerElement]` 初始化；独立打印实例通过 `createPrintStudio({ elements: [brandBoxElement] })` 初始化。两个运行时都要有定义，不能认为在设计器中注册后另一个打印实例就会自动获得它。

做成项目内置元素时，将纯定义加入 `../src/elements/index.ts` 的 `builtinElements`，预览映射加入 `src/designer/plugins/element-previews.ts`。完全新图形以 `rect-element.ts` 为模板实现自己的字段、预览及两个输出钩子。

### 10.3 动态注册与卸载

插件可调用 `ctx.elements.register(definition)`，清理时调用 `unregister(type)`。`ElementRegistry` 同类型重复注册会抛错，与命令同 ID 覆盖不同；初始化的 `elements` 选项会由 `createRegistries()` 处理同类型替换。

设计器内的注册表订阅会派生 `elements:changed`，刷新工具命令与定义查询。仅修改一个已注册定义的普通字段不等于调用注册表通知；运行期替换应通过明确的注销 / 注册流程完成，并考虑现存文档实例。

卸载元素定义前必须处理仍引用该类型的文档、模板和未完成交互，不能只移除工具按钮就认为清理完成。需要恢复原定义时保存原值，并仅在当前定义仍为自己注册的对象时清理，避免覆盖后续扩展。

### 10.4 预览组件与输出约定

预览组件接收 `node: ElementNode` 和 `pxPerMm: number`。几何模型使用 mm；SVG 可用节点尺寸作 viewBox，CSS 像素尺寸按需要转换。选择、拖动、锁定、草稿和工具模式下的权限由 `element-renderer.vue` 统一管理，预览不要重复实现这些判断。

`toHtml(ctx)` 仅返回元素内部内容；外壳的位置、尺寸、层级、不透明度和旋转由解析器统一处理。片段必须满足 XHTML 的标签闭合和属性引号要求；用户文本复用 `../src/core/render/html.ts` 的转义能力。

`toPdf(ctx)` 用 `ctx.draw` 或 `ctx.pdf` 绘制，单位为 mm，坐标原点在页面左上角。该钩子用于无旋转输出；旋转 PDF 由解析器通过 HTML/SVG `foreignObject` 光栅化处理，因此只验证原生 PDF 钩子不足以证明旋转正确。

### 10.5 能力钩子的选择

| 能力 | 适用场景与注意事项 |
| --- | --- |
| `normalizeProps(props)` | 创建 / 反序列化时的旧数据迁移，要求幂等 |
| `getMinSize(ctx)` | 元素自身的最小交互尺寸 |
| `measureSize(ctx)` | 属性改变后按内容修正宽高，返回尺寸补丁或空对象 |
| `aspectRatio` | 声明固定宽高比例约束 |
| `pointBased.createPoints/hitTest/migrateRect` | 点集是真实几何；包围盒派生，节点 rotation 恒为 0 |
| `inlineEditable.read/write/style` | 画布内联编辑，write 返回节点补丁 |
| `fileDrop.accepts/create` | 将文件拖入页面创建实例，支持异步构建 |
| `resolveBindings(ctx)` | 自定义结构化绑定，返回求值后的 props 与可选 skipKeys |
| `paginate(ctx)` | 根据可用页高生成片段，返回 `height/props/y` 或 null |
| `worker` | Worker 能力描述，还必须符合实际 Worker 清单 |

交互流程不应为新元素新增 `if (type === 'brandBox')` 分支；应通过上表中的定义或能力契约表达。创建自定义节点时，向 `createElement(type, overrides, ctx.elements)` 传入目标注册表。

## 11. 元素联动与布局规则

### 11.1 持久化几何联动使用布局注册

“修改 A 的高度，让 B 跟随移动”涉及持久化数据和撤销，不宜在 `element:updated` 监听里再次改 B。现有扩展点是 `store.layout.register(id, rule)`，类型如下：

```ts
type LayoutRule = (
  document: PrintDocument,
  movedElementIds: readonly string[],
) => ElementLayoutPatch[]
```

规则读取当前文档，返回 `{ id, patch }[]`；布局编排层负责写入。元素更新、批量变换等现有 action 会应用布局，再按该次操作语义提交历史。参考 `../src/designer/plugins/follow-layout.ts` 和 `src/core/follow-layout.ts`。

推荐把关系解析、拓扑排序、约束计算等纯逻辑放在 core，通过插件注册编排：

```ts
import { computeBusinessLayout } from '@/core/business-layout'

const removeLayout = ctx
  .store()
  .layout.register('custom:business-layout', (document, movedElementIds) => {
    return computeBusinessLayout(document, movedElementIds)
  })
```

这里的 `computeBusinessLayout` 是待实现的业务纯函数。优先检查现有跟随区块、循环区块是否已经表达了需求，避免建立第二套同类关系模型。

### 11.2 规则设计注意事项

- 持久化关系进入文档模型；只保存在插件闭包中的元素 ID 关系不能随文档保存和撤销。
- 规则返回补丁，不在计算函数中递归调用 `element.update()`。
- 规则按注册表顺序依次应用，后面的规则会读到前面规则的结果；系统不会自动求解所有规则的固定点。
- 同一几何字段由多个规则写入时需明确优先级和收敛规则；关系图需要考虑循环、目标删除和缺失引用。
- `movedElementIds` 用于表达直接移动的节点，不保证包含所有属性变化；尺寸关联应读取当前模型重新计算。
- `layout.apply()` 本身不提交历史，新增调用点需安排历史边界。注册新规则也不会自动应用，应显式决定是否立即布局以及如何提交。
- 编辑期布局规则不会自动安装到独立打印解析器；若联动依赖打印数据引起的尺寸变化，应同时检查文档展开流程，复用纯计算能力。

### 11.3 展示联动使用派生状态

属性字段显隐用 `showIf`；菜单状态用 `enabled/checked/label`；面板内容和横幅用 computed；操作结果通知用事件。只有需要修改文档的关联才进入 action / 布局规则。这样菜单、字段和提示可以共同观察同一状态，不维护多份选中标记。

## 12. 状态、事件与历史

### 12.1 状态修改与查询

文档唯一来源是 `store.document.data`，文档编辑唯一历史来源是 `store.history`。页面、元素、参考线、数据源和区块不要另存可编辑副本。

```ts
const store = ctx.store()
store.element.updateProps(nodeId, { fill: '#dbeafe' })
store.history.undo()
```

上例中的 `nodeId` 是已经定位的目标 ID。组件、命令和插件都使用命名空间 action；不直接写 `node.props` 或 `document.pages`。新全局状态由 `editor-store.ts` 聚合装配，子 store 通过依赖接口注入，不自行寻找其他子 store。

带参数的领域查询用返回函数的 computed getter，无参派生值用 computed。查询返回当前模型引用，不为读取再克隆状态；`element.find()`、`repeatGroup.find()` 等查询不触发 `action:*`。

### 12.2 连续编辑与一次撤销

```ts
store.element.update(nodeId, { x: nextX, y: nextY }, { transient: true })
store.history.commit()
```

这是更新与提交边界的示意：拖动中可多次调用 transient 更新，结束时只 commit 一次。批量节点编辑优先使用 `element.updateMany()`，统一应用布局和历史，不在循环中默认提交每个节点。

文档加载会重置历史，新建文档保留可撤销语义。新增关系和设置时，要确认它属于文档、视图偏好还是临时交互状态，不把 UI 布局塞进打印文档，也不将持久化属性藏在组件里。

### 12.3 事件订阅与扩展

事件类型定义在 `../src/core/events.ts`，采用 `<域>:<动作>`。常用事件：

| 事件 | 用途 |
| --- | --- |
| `selection:changed` | 读取选中 IDs 和节点 |
| `document:changed` | 任意文档变化，包含连续输入 / 拖动中间态 |
| `element:updated` | 节点补丁与 transient 标记 |
| `history:pushed / history:changed` | 历史提交、撤销重做可用状态 |
| `tool:changed / settings:changed` | 工具和视图设置变化 |
| `command:before/after/error` | 命令生命周期 |
| `action:<子域>.<动作>` | action 调用结果，例如 `action:guide.add` |

store 派生事件只在 `../src/designer/events/store-event-bindings.ts` 扩展；拖拽由 `core/pointer-drag.ts` 发射，命令事件由 `CommandRegistry` 发射。不要在 store、组件或业务插件里自行 emit 来通知其他模块。

新增事件先补 `DesignerEventMap`，再在固定出口派生；新增子 store 还需加入事件绑定层的订阅目录。通配和 action 监听都要保存解绑函数并在卸载时释放。不要在 `document:changed` 中无条件写文档，否则可能形成递归更新；高频事件上的耗时任务需限频或改为合适的提交边界。

## 13. 数据绑定、解析器与打印输出

### 13.1 扩展绑定能力

普通文本字段使用 `bindable: true` 进入默认表达式绑定；`InspectorBinding` 可自定义读写、追加和路径提示。属性路径绑定可复用 `../src/core/inspector.ts` 的 `propertyBinding('field' | 'collection', bindingKey?)`，表格结构化绑定参考 `table-element.ts`。

`ElementDefinition.resolveBindings()` 处理元素专属结构，返回已经求值的 `props`，通过 `skipKeys` 跳过不应再次做通用表达式解析的根属性。不要在预览组件里把示例数据写回模板；数据预览和打印输出应消费求值后的副本。

新属性需同时检查示例数据、真实打印数据、缺失字段告警、循环上下文和分页。`paginate`、`measureSize`、绑定求值应使用一致的布局与文本测量逻辑。

### 13.2 新增解析器

实现 `../src/parser/types.ts` 的 `DocumentParser<TOutput, TOptions>`：包含唯一 `id`、`label` 和异步 `parse(document, options?)`。通过初始化的 `parsers` 选项或 `ctx.parsers.register(parser)` 安装。

注册表同 ID 重复注册会抛错；替换前先注销，或在实例初始化时由 `createRegistries()` 替换。注册新格式后还需新增导出命令和结果下载逻辑；现有 `toHTML/toPDF` 固定走 `html/pdf`，不会自动识别任意格式。

新格式需要页面模板、变量、绑定、循环或分页时，复用 `../src/parser/prepare-document.ts` 的 `prepareDocument(document, input, elements)`。传入 input 时会进入文档展开；不传 input 时只解析页面模板和文档变量。预处理放在编排层统一安排，避免同一文档重复展开。

解析器只依赖核心契约和渲染能力；异常统一上抛。插件卸载时如果替换了解析器，应检查当前定义所有权，恢复之前的实现。

### 13.3 Worker 边界

Worker 能力判断位于 `../src/parser/worker-capabilities.ts`，Worker 实际装配还涉及 `render.worker.ts`、`worker-handler.ts` 和运行时。

自定义元素在主线程注册，不会将函数和 Vue 组件自动传入 Worker。即使声明 `worker: { canExpand, html }`，不在内置清单中的类型仍无法仅靠这个字段获得 Worker 支持；覆盖了关键输出或布局钩子也会影响能力判断。现有运行时据能力判断选择路径，扩展后应验证实际执行路径与输出一致性。

新增自定义文档变量也会影响 Worker 判定。需要真正增加 Worker 支持时，同步 Worker 可加载的纯定义与能力清单，并分别验证主线程和 Worker，不能只改能力标记。

## 14. 异常、国际化与资源清理

### 14.1 异常分类

| 情况 | 处理方式 |
| --- | --- |
| 未注册类型、契约被违反等编程错误 | `throw new Error(...)`，尽早失败 |
| 导出失败、文档无效等用户需要知道的领域失败 | `throw new DesignerException(userMessage)` |
| 未选中、取消、表单校验等预期分支 | 守卫、`ui.toast()` 或字段就地提示 |
| 独立异步任务失败 | `ctx.errors.capture(error, { source })` |

命令错误经 `command:error` 自动汇入 `ctx.errors`，组件树由异常边界处理。不要 `catch + toast` 吞错；需要新展示方式时扩展 `errors.addRule()`，参考 `../src/designer/plugins/error-handling.ts`，保存并释放规则移除函数。`SilentException` 用于深异步链中已经提示过的中止。

### 14.2 国际化与代码约束

界面文案加入 `src/locales/translations/<locale>/<namespace>.json`，使用多段点分小驼峰 key。统一通过 `../src/locales/runtime.ts` 的 `trans`；对象配置使用 getter，组件派生内容用 computed，保证切换语言时更新。不要在模块加载时把译文存成永久字符串。

Vue 文件按 `<script>`、`<template>`、`<style>` 排列，业务函数使用 `function`，CSS 自定义类使用 BEM；TDesign 组件使用 `<t-*>`。禁止 `as any`、隐式返回对象的箭头函数，以及为元素差异硬编码类型分支。

### 14.3 卸载检查

插件按安装逆序释放所持资源：事件监听、命令、面板、布局规则、错误规则、注册表项、定时器、watch 和未完成异步任务。命令优先使用 `registerScoped()`；其他注册表核对具体返回值，不假定所有 `register()` 都返回清理函数。

当使用覆盖机制时，先记录原定义，清理前确认当前项仍属于本插件，防止删除后续扩展。多实例共享注册项还需引用计数。未完成异步任务在卸载后应中止或忽略结果，避免继续写入已销毁的上下文。

## 15. 验证与问题定位

### 15.1 基础验证

```sh
pnpm build
```

这是项目要求的必过检查，包含类型检查、Web 构建和库构建。涉及契约或行为的扩展，按修改范围补充并运行测试；现有测试主要位于 `../src/designer/__tests__`、`src/core/__tests__/`、`src/elements/__tests__/` 和 `src/parser/__tests__/`。

建议参照的测试包括 `extension-contracts.test.ts`、`command-shortcuts.test.ts`、`menu-layer-regressions.test.ts`、`panel-layout.test.ts`、`inspector-binding.test.ts`、`inspector-presentation.test.ts` 和 `render-runtime.test.ts`。

### 15.2 事件流验证

涉及事件流修改时，在 dev 控制台执行：

```js
const stopDesignerEvents = window.__designer.events.on('*', console.log)
```

操作完成后调用 `stopDesignerEvents()` 解绑。该全局调试入口由仓库应用的 `installDesigner()` 在 dev 模式挂载；嵌入式独立实例使用 `ready` 回传的上下文做同样订阅，不假定全局变量就是当前实例。

检查一次菜单点击是否只执行一次命令、一次编辑是否产生预期历史、拖拽中是否带 transient 标记，以及卸载后监听是否停止。新增查询不应出现 `action:*` 查询事件。

### 15.3 按扩展范围验收

| 扩展 | 需要验证的实际行为 |
| --- | --- |
| 命令 / 菜单 | 顺序、翻译、禁用与执行守卫、带参、动态标题、覆盖恢复 |
| 快捷键 | 输入框、弹窗、可编辑区、冲突、实例范围、默认浏览器行为 |
| 工具 | 创建、切换、取消、锁定、命中、拖拽和卸载 |
| 属性字段 | 面板 / 弹窗一致，advanced/showIf，绑定、提交与撤销 |
| 面板 / 浮窗 / 横幅 | 窄宽度、停靠、拖动、层级、焦点、关闭与目标删除 |
| 元素 | 加载保存、默认值、预览、缩放、旋转、HTML / PDF 输出 |
| 联动 | 多选变换、循环关系、删除引用、一次撤销完整恢复 |
| 数据与输出 | 示例 / 实际数据、模板、变量、循环、分页、主线程 / Worker |
| 所有插件 | 安装 → 操作 → 卸载 → 再安装，多实例互不干扰 |

### 15.4 常见问题

| 表现 | 优先检查 |
| --- | --- |
| 命令有快捷键却没有菜单 | 是否配置现有 `group`；`menuItems()` 是否为空 |
| 菜单已禁用，调用仍会执行 | `enabled` 不是执行守卫，检查 `run()` |
| 新命令未出现在右键菜单 | 是否加入对应触发位置的命令清单 |
| 注册了工具命令却没有按钮 | 工具栏消费 `buildToolList()`，任意命令不会自动成为工具 |
| 有元素工具但画布不显示图形 | 目标实例是否注册定义及 `previewComponent` |
| 设计器正常，独立打印失败 | 打印实例是否也传入纯元素定义；是否错误依赖 designer |
| 设置弹窗关闭后属性仍保留 | 现有元素设置是即时编辑，关闭不回滚 |
| 面板字段缺失而弹窗存在 | 检查 `advanced`、`showIf` 和单选 / 多选分支 |
| 编辑后无法按预期撤销 | transient 更新是否在结束时 commit；是否逐节点多次提交 |
| 卸载一个实例导致其他实例控件失效 | 共享表单注册项是否有引用计数和所有权检查 |
| 自定义元素未走 Worker | 类型是否进入实际 Worker 清单，钩子是否通过能力判断 |
