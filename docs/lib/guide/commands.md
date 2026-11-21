# 命令

命令是设计器里「可被命名的动作」：菜单项、快捷键、右键菜单、编程调用都指向同一条命令（`CommandDefinition`）。新增功能 = 注册一条命令，自动获得快捷键与菜单能力；替换功能 = 注册同 id 命令整条替换。

## 命令机制

```ts
interface CommandDefinition {
  id: string              // 点分命名空间，如 'edit.undo'
  title: string           // 默认标题（菜单 / 日志展示）
  run: (ctx, ...args) => unknown   // 执行体，ctx 提供事件总线 / 注册表 / store
  group?: 'file' | 'edit' | 'page' | 'data' | 'layout' | 'view' | 'export' | 'help'  // 菜单分组；缺省 = 不进菜单
  shortcut?: string | string[]     // 快捷键，如 'Ctrl+S'；声明即自动获得键盘触发
  order?: number          // 组内排序
  icon?: string | fn      // 菜单图标
  label?: () => string    // 随状态变化的菜单标题（如 锁定/解锁）
  checked?: () => boolean // 视图开关类菜单勾选态
  enabled?: () => boolean // 返回 false 时菜单置灰（快捷键不受影响）
  danger?: boolean        // 危险操作（红色强调）
  dividerBefore?: boolean // 菜单条目前插入分隔线
  submenu?: …             // 归入二级子菜单（如「对齐」）
  segment?: …             // 相关命令合并为一行分段选择器
  preventDefault?: boolean // 快捷键是否阻止浏览器默认行为（缺省 true）
}
```

要点：

- **同 id 重复注册 = 整条替换**：插件可据此覆盖内置行为（如替换保存行为）。
- 命令执行会派发事件：`command:before` → 内部通知 → `command:after`；失败派发 `command:error`（原错误上抛），未注册 id 派发 `command:unknown`。
- 菜单 / 快捷键 / 右键菜单索引由命令注册表自动生成，`commands:changed` 事件通知重建。

## 宿主如何调用与扩展命令

设计器实例不直接暴露命令注册表，宿主通过**插件**访问。以下示例在已有的 `studio` 实例上安装插件：

```ts
import { definePlugin } from '@printstack/print-studio'

const myCommands = definePlugin({
  manifest: {
    apiVersion: '1.0',
    commands: ['edit.undo'],
    id: 'my-company:commands',
    permissions: ['commands', 'document:read', 'ui'],
    version: '1.0.0',
  },
  async setup(ctx) {
    // 编程调用内置命令（与点击菜单等效）
    await ctx.commands.execute('edit.undo')

    // 注册新命令（自动进菜单，可声明快捷键）
    ctx.commands.register({
      id: 'my-company.export.json',
      title: '导出业务 JSON',
      group: 'export',
      order: 90,
      shortcut: 'Ctrl+Alt+E',
      run: () => {
        ctx.output.download(
          'template.json',
          new Blob([JSON.stringify(ctx.document.getDocument())]),
        )
      },
    })

    // 整条替换内置命令
    ctx.overrides.command({
      group: 'file',
      id: 'file.save',
      order: 3,
      shortcut: 'Ctrl+S',
      title: '保存',
      async run() {
        const response = await fetch('/api/templates/current', {
          body: JSON.stringify(ctx.document.getDocument()),
          headers: { 'Content-Type': 'application/json' },
          method: 'PUT',
        })
        if (!response.ok) {
          throw new Error(`保存模板失败：${response.status}`)
        }
      },
    })
  },
})

await studio.use(myCommands)
```

- 覆盖保存命令前，先将示例中的 `/api/templates/current` 替换为宿主的保存接口。`commands`、`document:read` 和 `ui` 权限分别用于命令、文档读取和下载。
- `ctx.commands.execute(id, ...args)` 返回 `Promise<boolean>`，成功时解析为 `true`；未注册命令会抛出异常。调用宿主命令还需在 manifest 的 `commands` 中声明命令 ID。
- `ctx.overrides.command()` 替换整条命令；如需保留菜单位置和快捷键，在新定义中显式声明。插件命令 API 细节见[插件与扩展](../reference/plugins)。
- 未挂载设计器的纯输出场景，直接用实例方法（`studio.print()` 等），无需命令层。

## 内置命令目录

内置命令分四类：**菜单命令**（进菜单 + 快捷键）、**域命令**（桥接实例方法与命令层，不进菜单）、**动态命令**（按模式生成的一组命令）、**插件命令**（内置插件注册）。

### 文件（file）

| 命令 id | 快捷键 | 说明 |
| --- | --- | --- |
| `file.new` |  | 新建文档；页面或页面模板有元素时打开确认对话框 |
| `document.create` |  | 直接创建新文档，不显示确认；由 `file.new` 或确认对话框调用 |
| `file.open` | `Ctrl+O` | 打开本地模板 JSON 文件 |
| `file.save` | `Ctrl+S` | 保存：调用宿主配置的 `onSave`；未配置时菜单置灰 |
| `file.pageSetup` |  | 打开页面设置对话框；参数 `[pageId?]` |

### 编辑（edit）

| 命令 id | 快捷键 | 说明 |
| --- | --- | --- |
| `edit.undo` | `Ctrl+Z` | 撤销 |
| `edit.redo` | `Ctrl+Shift+Z` / `Ctrl+Y` | 重做 |
| `edit.copy` | `Ctrl+C` | 复制选区到剪贴板 |
| `edit.cut` | `Ctrl+X` | 剪切选区 |
| `edit.paste` | `Ctrl+V` | 将复制选区的包围盒中心对准当前视口中心 |
| `edit.pasteInPlace` | `Ctrl+Shift+V` | 保留复制时的文档全局坐标 |
| `edit.pasteAtCursor` | `Ctrl+Alt+V` | 将复制选区的包围盒中心对准鼠标位置；从右键菜单执行时以右键点击处为准 |
| `edit.pasteSamePagePosition` | — | 以首个源页面左上角为基准，保留选区的相对位置并粘贴到当前页面 |
| `edit.delete` | `Delete` / `Backspace` | 删除选区元素 |
| `edit.duplicate` | `Ctrl+D` | 原位创建选区副本 |
| `edit.selectAll` | `Ctrl+A` | 全选当前页元素 |
| `edit.cancel` | `Esc` | 退出内联编辑 / 回到选择工具 / 清空选区（不阻止浏览器默认行为） |
| `edit.clearPage` |  | 清空当前页全部内容（危险操作） |

视口中心、鼠标位置或原始文档坐标可以落在其他页面；若该页面容得下完整选区，粘贴后该页面将成为活动页。粘贴位置不可用，或没有页面容得下指定位置的选区包围盒时，改为在当前页面居中粘贴，不缩放元素。

页面空白处右键提供粘贴和全选；页面外的画布右键提供背景预设及自定义颜色。

### 页面（page）

| 命令 id               | 说明                                     |
| --------------------- | ---------------------------------------- |
| `page.add`            | 新增页面                                 |
| `page.copy`           | 复制当前页                               |
| `page.remove`         | 删除页面；参数 `[pageId?]`，缺省当前页   |
| `page.applyTemplate`  | 打开「应用模板」对话框；参数 `[pageId?]` |
| `page.detachTemplate` | 解除页面与模板的关联；参数 `[pageId?]`   |

### 布局（layout，需选中元素）

| 命令 id | 说明 |
| --- | --- |
| `element.align.{mode}` | 按 `mode` 对齐选区；`mode ∈ left \| hcenter \| right \| top \| vcenter \| bottom`，支持「选区 / 页面 / 关键对象」基准 |
| `element.distribute.{mode}` | 按 `mode` 等距分布选区（首尾不动） |
| `element.distributeSpacing.{direction}` | 按相邻间距等距分布；`direction ∈ h \| v` |
| `element.setKeyObject` | 设置对齐基准关键对象；参数 `[id?]` |
| `element.clearKeyObject` | 清除关键对象基准 |
| `element.group` | 将选中元素成组 |
| `element.ungroup` | 解散选中元素组 |
| `element.bringForward` / `element.bringFront` | 上移一层 / 置顶 |
| `element.sendBackward` / `element.sendBack` | 下移一层 / 置底 |
| `element.rename` | 重命名元素 |
| `element.toggleLock` | 锁定 / 解锁元素（菜单标题随状态变化） |
| `element.toggleVisibility` | 显示 / 隐藏元素 |
| `element.nudge` | 方向键微移（`Shift` 加大步长；随快捷键触发，不进菜单） |

### 数据（data）

| 命令 id                     | 说明                            |
| --------------------------- | ------------------------------- |
| `data.manage`               | 打开数据源管理对话框            |
| `data.createFollow`         | 创建跟随区块                    |
| `data.joinFollow`           | 把选中元素加入已有跟随区块      |
| `data.editFollow`           | 编辑跟随区块；参数 `[blockId]`  |
| `data.removeFollow`         | 移除跟随区块（保留成员元素）    |
| `data.removeFollowMembers`  | 把选中元素移出跟随区块          |
| `data.locateFollowElements` | 定位跟随区块的成员元素          |
| `data.manageFollowBlocks`   | 打开跟随区块管理对话框          |
| `data.locateFollow`         | 画布定位到跟随区块              |
| `data.createRepeat`         | 创建循环区块                    |
| `data.manageRepeatGroups`   | 打开循环区块管理对话框          |
| `data.editRepeatGroup`      | 编辑循环区块；参数 `[groupId]`  |
| `data.locateRepeatGroup`    | 画布定位到循环区块              |
| `data.removeRepeatGroup`    | 删除循环区块；参数 `[groupId?]` |
| `data.removePageGroups`     | 删除当前页全部区块              |

`data.createFollow`、`data.editFollow`、`data.editRepeatGroup` 可在最后传入当前对话框的 `parentSessionId`（数字），将设置对话框压入父会话上方。会话 ID 已失效时不打开新对话框。

### 视图（view）

| 命令 id | 说明 |
| --- | --- |
| `view.zoomIn` / `view.zoomOut` | 围绕当前视图放大 / 缩小画布，优先保留可见页面 |
| `view.zoomFit` | 缩放至适配窗口 |
| `view.zoomActual` | 恢复 100% |
| `view.centerPages` | 视图居中页面 |
| `view.toggleRulers` / `view.toggleGrid` / `view.toggleGuides` / `view.toggleMargins` | 切换标尺 / 网格 / 参考线 / 页边距显示 |
| `view.toggleGuidesLock` | 锁定全部参考线（禁止拖动 / 拖出新建） |
| `view.newGuide` | 新建参考线 |
| `view.clearGuides` | 清空参考线 |
| `view.theme.light` / `view.theme.dark` / `view.theme.system` | 右上角主题选择（浅色 / 深色 / 跟随系统） |
| `canvas.background.custom` | 自定义画布背景色 |

### 输出（export）

| 命令 id | 说明 |
| --- | --- |
| `export.preview` | 打开预览（可带业务数据） |
| `export.print` | 调起浏览器打印 |
| `export.html` | 导出 HTML 文件 |
| `export.pdf` | 导出 PDF 文件 |
| `export.pause` / `export.resume` / `export.cancel` | 批量导出的暂停 / 恢复 / 取消（仅导出进行中可用） |

### 帮助与右键

| 命令 id | 说明 |
| --- | --- |
| `help.tutorials` | 打开「学习使用 Print Studio」，仅提供「销售送货单」教程 |
| `element.openSettings` | 打开元素设置对话框（仅同类型选区可用） |
| `element.resetPreviewSize` | 重置自适应元素为实测高度 |
| `template.pageSetup` | 打开模板编辑中的页面设置；参数 `[pageId?]`。切换到其他编辑上下文时，结束模板编辑后会恢复仍有效的原对话框 |
| `guide.delete` / `guide.edit` | 参考线右键菜单：删除 / 编辑 |

### 动态命令（按模式生成）

| 模式 | 示例 | 说明 |
| --- | --- | --- |
| `tool.use.<toolId>` | `tool.use.select`、`tool.use.hand` | 切换工具；自定义工具注册后同样获得 `tool.use.*` 命令 |
| `element:<type>` 元素工具 | `tool.use.element:text` | 选中后点击画布创建对应类型元素 |

### 域命令（不进菜单，桥接实例方法）

域命令把实例方法（`studio.page.create()` 等）桥接进命令层，供快捷键、插件、UI 复用；宿主一般直接用实例方法而非这些命令。按域列举：

| 域 | 命令 id |
| --- | --- |
| 文档 | `document.load` / `document.loadJson` / `document.rename` / `document.save` / `history.commit` |
| 页面 | `page.create` / `page.update` / `page.activate` / `page.copy` / `page.remove` / `scope.updatePage` / `continuation.editLayout` |
| 页面模板 | `template.create` / `template.createFromPage` / `template.import` / `template.update` / `template.updatePage` / `template.rename` / `template.remove` / `template.enterEdit` / `template.exitEdit` / `template.detach` / `template.apply` / `template.applyRange` |
| 参考线 | `guide.create` / `guide.move` |
| 元素 | `element.add` / `element.update` / `element.updateProps` / `element.setName` / `element.removeIds` / `element.duplicate` / `element.reorder` / `element.sendTo` / `element.align` / `element.distribute` / `element.distributeSpacing` / `element.nudge` / `element.moveByDisplayIndex` / `element.moveLayerNodes` / `element.toggleLock` / `element.toggleVisibility` |
| 元素分组 | `elementGroup.create` / `elementGroup.ungroup` / `elementGroup.remove` / `elementGroup.rename` / `elementGroup.toggleCollapsed` / `elementGroup.toggleFlag` / `elementGroup.selectMembers` |
| 跟随区块 | `followBlock.create` / `followBlock.update` / `followBlock.addMembers` / `followBlock.removeMembers` / `followBlock.remove` |
| 循环区块 | `repeatGroup.create` / `repeatGroup.applyToSelection` / `repeatGroup.update` / `repeatGroup.remove` |
| 数据源 | `dataSource.upsert` / `dataSource.remove` |
| 剪贴板与选区 | `edit.copy` / `edit.cut` / `edit.paste` / `edit.delete` / `edit.duplicate` / `edit.selectAll` / `edit.undo` / `edit.redo` / `selection.set` / `selection.clear` |
| 画布 | `canvas.setBackground` |
| 输出 | `output.html` / `output.json` / `output.pdf` / `output.preview` / `output.print` / `preview.print` |

### 内置插件命令

| 命令 id | 说明 |
| --- | --- |
| `file.templateLibrary` | 打开模板库对话框 |
| `templateLibrary.apply` / `.create` / `.upload` / `.update` / `.delete` | 模板库操作：选用 / 存入当前文档 / 上传 JSON / 更新 / 删除；Provider 未实现对应能力时提示只读 |
| `view.resetPanels` | 重置面板布局 |
| `tutorial.start` | 从教程对话框启动「销售送货单」；参数仅接受 `delivery`，其他值不会启动播放 |
| `tutorial.activateEvenPage` / `tutorial.next` / `tutorial.exit` / `tutorial.finish` | 新手引导流程控制 |

## 相关阅读

- 事件目录与 `command:*` 事件：[事件](./events)
- 插件注册 / 替换命令的完整契约：[插件与扩展](../reference/plugins)
