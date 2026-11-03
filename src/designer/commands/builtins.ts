/**
 * 内置命令全集：与既有快捷键 / 菜单行为逐条对应（1:1 迁移）。
 * 设计器外壳（designer-shell）不再硬编码任何按键或菜单动作——
 * 全部经命令注册表分发，扩展可注册同 id 命令整条替换内置行为。
 *
 * 快捷键触发行为保持：preventDefault 仅在原有调用了 preventDefault 的按键上生效；
 * 复制/剪切/粘贴、工具字母键、Esc 放行浏览器默认行为（preventDefault: false）。
 */

import { clamp } from '@/core/units'
import type { CommandDefinition } from '@/designer/commands/types'
import type { EditorContext } from '@/designer/context/editor-context'
import { useDocumentActions } from '@/designer/services/document-actions'
import { getStageController } from '@/designer/services/stage-service'
import { buildToolList } from '@/designer/tools'

/** 选区谓词：与原菜单禁用逻辑一致 */
function selectionLocked(ctx: EditorContext): boolean {
  return ctx.store().selectedNodes.some(node => node.locked)
}

export function installBuiltinCommands(ctx: EditorContext): void {
  const store = () => ctx.store()
  const actions = () => useDocumentActions()
  const hasSelection = () => store().selectedNodes.length > 0

  const commands: CommandDefinition[] = [
    /* ---------------- 文件 ---------------- */
    {
      id: 'file.new',
      title: '新建文档',
      icon: 'file',
      group: 'file',
      order: 1,
      run: ctx_ => ctx_.store().newDocument(),
    },
    {
      id: 'file.open',
      title: '打开 JSON…',
      icon: 'upload',
      shortcut: 'Ctrl+O',
      group: 'file',
      order: 2,
      run: () => actions().openJson(),
    },
    {
      id: 'file.save',
      title: '保存 JSON',
      icon: 'download',
      shortcut: 'Ctrl+S',
      group: 'file',
      order: 3,
      run: () => actions().saveJson(),
    },
    {
      id: 'file.pageSetup',
      title: '页面设置…',
      icon: 'sliders',
      group: 'file',
      order: 10,
      dividerBefore: true,
      run: ctx_ => ctx_.store().openDialog('page', ctx_.store().activePageId),
    },

    /* ---------------- 编辑 ---------------- */
    {
      id: 'edit.undo',
      title: '撤销',
      icon: 'undo',
      shortcut: 'Ctrl+Z',
      group: 'edit',
      order: 1,
      enabled: () => store().canUndo,
      run: ctx_ => ctx_.store().undo(),
    },
    {
      id: 'edit.redo',
      title: '重做',
      icon: 'redo',
      shortcut: ['Ctrl+Shift+Z', 'Ctrl+Y'],
      group: 'edit',
      order: 2,
      enabled: () => store().canRedo,
      run: ctx_ => ctx_.store().redo(),
    },
    {
      id: 'edit.copy',
      title: '复制',
      icon: 'copy',
      shortcut: 'Ctrl+C',
      group: 'edit',
      order: 10,
      dividerBefore: true,
      preventDefault: false,
      enabled: hasSelection,
      run: ctx_ => ctx_.store().copySelection(),
    },
    {
      id: 'edit.cut',
      title: '剪切',
      icon: 'cut',
      shortcut: 'Ctrl+X',
      group: 'edit',
      order: 11,
      preventDefault: false,
      enabled: hasSelection,
      run: ctx_ => ctx_.store().cutSelection(),
    },
    {
      id: 'edit.paste',
      title: '粘贴',
      icon: 'paste',
      shortcut: 'Ctrl+V',
      group: 'edit',
      order: 12,
      preventDefault: false,
      enabled: () => store().clipboard.length > 0,
      run: ctx_ => ctx_.store().pasteClipboard(),
    },
    {
      id: 'edit.delete',
      title: '删除',
      icon: 'trash',
      shortcut: ['Delete', 'Backspace'],
      group: 'edit',
      order: 13,
      danger: true,
      // 选中参考线时同样可删（同 PS：选中参考线按 Delete），锁定参考线除外
      enabled: () => {
        const editor = store()
        if (editor.selectedGuide) {
          return !editor.settings.guidesLocked
        }
        return hasSelection() && !selectionLocked(ctx)
      },
      run: (ctx_) => {
        const editor = ctx_.store()
        // 参考线优先：参考线与元素选择互斥，二者不会同时存在
        if (editor.selectedGuide) {
          void ctx_.commands.execute('guide.delete')
          return
        }
        editor.removeSelection()
      },
    },
    {
      id: 'edit.selectAll',
      title: '全选',
      shortcut: 'Ctrl+A',
      group: 'edit',
      order: 14,
      run: ctx_ => ctx_.store().selectAll(),
    },
    {
      id: 'edit.cancel',
      title: '取消 / 返回选择工具',
      shortcut: 'Escape',
      preventDefault: false,
      run: (ctx_) => {
        const editor = ctx_.store()
        if (editor.activeTool !== 'select') {
          editor.setTool('select')
          return
        }
        editor.draftElement = null
        editor.draftPageId = ''
        editor.editingId = null
        editor.clearSelection()
      },
    },
    {
      id: 'edit.clearPage',
      title: '清空当前页面',
      group: 'edit',
      order: 20,
      dividerBefore: true,
      danger: true,
      run: () => actions().clearActivePage(),
    },
    {
      id: 'edit.duplicate',
      title: '创建副本',
      label: () => {
        const count = store().selectionIds.length
        return count > 1 ? `复制 ${count} 个元素` : '创建副本'
      },
      icon: 'copy',
      shortcut: 'Ctrl+D',
      enabled: () => hasSelection() && !selectionLocked(ctx),
      run: ctx_ => ctx_.store().duplicateNodes(ctx_.store().selectionIds),
    },

    /* ---------------- 视图 ---------------- */
    {
      id: 'view.zoomIn',
      title: '放大',
      shortcut: 'Ctrl+=',
      group: 'view',
      order: 1,
      run: ctx_ => ctx_.store().setZoom(clamp(ctx_.store().zoom * 1.25, 0.05, 8)),
    },
    {
      id: 'view.zoomOut',
      title: '缩小',
      shortcut: 'Ctrl+-',
      group: 'view',
      order: 2,
      run: ctx_ => ctx_.store().setZoom(clamp(ctx_.store().zoom / 1.25, 0.05, 8)),
    },
    {
      id: 'view.zoomFit',
      title: '适应窗口',
      icon: 'fit',
      shortcut: 'Ctrl+0',
      group: 'view',
      order: 3,
      run: () => getStageController()?.fitToViewport(),
    },
    {
      id: 'view.zoomActual',
      title: '实际大小',
      shortcut: 'Ctrl+1',
      group: 'view',
      order: 4,
      run: ctx_ => ctx_.store().setZoom(1),
    },
    {
      id: 'view.toggleRulers',
      title: '显示标尺',
      group: 'view',
      order: 10,
      dividerBefore: true,
      checked: () => store().settings.showRulers,
      run: ctx_ => { ctx_.store().settings.showRulers = !ctx_.store().settings.showRulers },
    },
    {
      id: 'view.toggleGrid',
      title: '显示网格',
      group: 'view',
      order: 11,
      checked: () => store().settings.showGrid,
      run: ctx_ => { ctx_.store().settings.showGrid = !ctx_.store().settings.showGrid },
    },
    {
      id: 'view.toggleGuides',
      title: '显示参考线',
      group: 'view',
      order: 12,
      checked: () => store().settings.showGuides,
      run: ctx_ => { ctx_.store().settings.showGuides = !ctx_.store().settings.showGuides },
    },
    {
      id: 'view.toggleGuidesLock',
      title: '锁定参考线',
      shortcut: 'Ctrl+Alt+;',
      group: 'view',
      order: 13,
      checked: () => store().settings.guidesLocked,
      run: ctx_ => { ctx_.store().settings.guidesLocked = !ctx_.store().settings.guidesLocked },
    },
    {
      id: 'view.newGuide',
      title: '新建参考线…',
      group: 'view',
      order: 14,
      run: ctx_ => ctx_.store().openDialog('guide', ctx_.store().activePageId),
    },
    ...([
      ['vertical', '页面排列：纵向'],
      ['horizontal', '页面排列：横向'],
      ['grid', '页面排列：网格'],
    ] as const).map(([mode, title], index) => ({
      id: `view.pageLayout.${mode}`,
      title,
      group: 'view' as const,
      order: 15 + index,
      dividerBefore: index === 0,
      checked: () => store().settings.pageLayoutMode === mode,
      run: (ctx_: EditorContext) => { ctx_.store().settings.pageLayoutMode = mode },
    })),
    {
      id: 'view.clearGuides',
      title: '清除参考线',
      group: 'view',
      order: 20,
      dividerBefore: true,
      enabled: () => store().document.pages.some(page => page.guides.length > 0),
      run: ctx_ => ctx_.store().clearGuides(),
    },

    /* ---------------- 参考线单条操作（右键菜单 / Delete 键，带参命令） ---------------- */
    {
      // 删除单条参考线：args = [pageId, guideId]；缺省时删除当前选中的参考线
      //（edit.delete 在参考线选中时转发到这里，替换本命令即可整体改掉两条路径）
      id: 'guide.delete',
      title: '删除参考线',
      icon: 'trash',
      danger: true,
      run: (ctx_, ...args) => {
        const editor = ctx_.store()
        const [pageId, guideId] = args as [string | undefined, string | undefined]
        const selected = editor.selectedGuide
        const target = pageId && guideId
          ? { pageId, guideId }
          : (selected ? { pageId: selected.page.id, guideId: selected.guide.id } : null)
        if (!target) {
          return
        }
        editor.removeGuide(target.pageId, target.guideId)
        editor.selectGuide(null)
        editor.pushHistory()
      },
    },
    {
      // 编辑单条参考线精确位置：args = [pageId, guideId]（同双击参考线）
      id: 'guide.edit',
      title: '编辑参考线位置…',
      icon: 'sliders',
      run: (ctx_, ...args) => {
        const [pageId, guideId] = args as [string | undefined, string | undefined]
        ctx_.store().openDialog('guide', pageId, undefined, guideId)
      },
    },

    /* ---------------- 页面 ---------------- */
    {
      id: 'page.add',
      title: '添加页面…',
      icon: 'plus',
      group: 'page',
      order: 1,
      run: ctx_ => ctx_.store().openDialog('page'),
    },
    {
      id: 'page.copy',
      title: '复制当前页',
      icon: 'copy',
      group: 'page',
      order: 2,
      run: (ctx_) => {
        const editor = ctx_.store()
        if (editor.activePageId) {
          editor.copyPage(editor.activePageId)
        }
      },
    },
    {
      id: 'page.remove',
      title: '删除当前页',
      icon: 'trash',
      group: 'page',
      order: 3,
      danger: true,
      enabled: () => store().document.pages.length > 1,
      run: (ctx_) => {
        const editor = ctx_.store()
        if (editor.activePageId) {
          editor.removePage(editor.activePageId)
        }
      },
    },

    /* ---------------- 数据 ---------------- */
    {
      id: 'data.manage',
      title: '数据源管理…',
      icon: 'database',
      group: 'data',
      order: 1,
      run: ctx_ => ctx_.store().openDialog('datasource'),
    },
    {
      id: 'data.createRepeat',
      title: '组合为循环区块…',
      icon: 'loop',
      group: 'data',
      order: 2,
      help: '把选中元素定义为循环区块，打印时按数组逐项生成副本',
      run: (ctx_) => {
        const editor = ctx_.store()
        if (editor.selectedNodes.length === 0) {
          editor.toast('请先在画布选中要组合的元素（可 Ctrl 多选），再执行此操作')
          return
        }
        editor.openDialog('repeat')
      },
    },
    {
      // 带参命令：动态菜单（循环区块列表）与右键菜单调用，execute('data.editRepeatGroup', groupId)
      id: 'data.editRepeatGroup',
      title: '循环区块设置…',
      icon: 'loop',
      run: (ctx_, ...args) => ctx_.store().openDialog('repeat', undefined, args[0] as string | undefined),
    },
    {
      id: 'data.removeRepeatGroup',
      title: '解除循环区块',
      icon: 'close',
      run: (ctx_, ...args) => ctx_.store().removeRepeatGroup(args[0] as string),
    },
    {
      id: 'data.removePageGroups',
      title: '删除当前页循环区块',
      icon: 'trash',
      group: 'data',
      order: 20,
      danger: true,
      enabled: () => (store().document.repeatGroups ?? []).some(item => item.pageId === store().activePageId),
      run: (ctx_) => {
        const editor = ctx_.store()
        const groups = (editor.document.repeatGroups ?? []).filter(item => item.pageId === editor.activePageId)
        if (groups.length === 0) {
          editor.toast('当前页没有循环区块')
          return
        }
        for (const group of groups) {
          editor.removeRepeatGroup(group.id)
        }
      },
    },

    /* ---------------- 导出 ---------------- */
    {
      id: 'export.preview',
      title: '打印预览…',
      icon: 'eye',
      group: 'export',
      order: 1,
      run: ctx_ => ctx_.store().openDialog('preview'),
    },
    {
      id: 'export.print',
      title: '打印',
      icon: 'printer',
      shortcut: 'Ctrl+P',
      group: 'export',
      order: 2,
      run: () => actions().printDocument(),
    },
    {
      id: 'export.html',
      title: '导出 HTML',
      icon: 'download',
      group: 'export',
      order: 10,
      dividerBefore: true,
      run: () => actions().exportHtml(),
    },
    {
      id: 'export.pdf',
      title: '导出 PDF',
      icon: 'download',
      group: 'export',
      order: 11,
      run: () => actions().exportPdf(),
    },

    /* ---------------- 层级（右键菜单 + Ctrl+[ / ]） ---------------- */
    {
      id: 'element.openSettings',
      title: '元素设置…',
      icon: 'sliders',
      help: '在独立弹窗中集中调整元素属性与样式',
      enabled: () => store().selectedNodes.length > 0,
      run: ctx_ => ctx_.store().openDialog('element'),
    },
    {
      id: 'element.bringForward',
      title: '上移一层',
      icon: 'layer-up',
      shortcut: 'Ctrl+]',
      enabled: () => hasSelection() && !selectionLocked(ctx),
      run: ctx_ => ctx_.store().reorderSelection(1),
    },
    {
      id: 'element.sendBackward',
      title: '下移一层',
      icon: 'layer-down',
      shortcut: 'Ctrl+[',
      enabled: () => hasSelection() && !selectionLocked(ctx),
      run: ctx_ => ctx_.store().reorderSelection(-1),
    },
    {
      id: 'element.bringFront',
      title: '置于顶层',
      icon: 'front',
      enabled: () => hasSelection() && !selectionLocked(ctx),
      run: ctx_ => ctx_.store().sendSelectionTo('front'),
    },
    {
      id: 'element.sendBack',
      title: '置于底层',
      icon: 'back',
      enabled: () => hasSelection() && !selectionLocked(ctx),
      run: ctx_ => ctx_.store().sendSelectionTo('back'),
    },

    /* ---------------- 元素旗标（右键菜单） ---------------- */
    {
      id: 'element.toggleLock',
      title: '锁定 / 解锁',
      label: () => (store().selectedNodes[0]?.locked ? '解锁' : '锁定'),
      icon: () => (store().selectedNodes[0]?.locked ? 'unlock' : 'lock'),
      enabled: hasSelection,
      run: (ctx_) => {
        const editor = ctx_.store()
        const id = editor.selectedNodes[0]?.id
        if (id) {
          editor.toggleNodeFlag(id, 'locked')
        }
      },
    },
    {
      id: 'element.toggleVisibility',
      title: '隐藏',
      icon: 'eye-off',
      enabled: hasSelection,
      run: (ctx_) => {
        const editor = ctx_.store()
        const id = editor.selectedNodes[0]?.id
        if (id) {
          editor.toggleNodeFlag(id, 'visible')
        }
      },
    },

    /* ---------------- 对齐与分布（编程调用 / 扩展入口） ---------------- */
    ...([
      ['left', '左对齐'],
      ['hcenter', '水平居中'],
      ['right', '右对齐'],
      ['top', '顶对齐'],
      ['vcenter', '垂直居中'],
      ['bottom', '底对齐'],
    ] as const).map(([mode, title]) => ({
      id: `element.align.${mode}`,
      title: `对齐：${title}`,
      enabled: hasSelection,
      run: (ctx_: EditorContext) => ctx_.store().alignSelection(mode),
    })),
    {
      id: 'element.distribute.h',
      title: '水平分布',
      enabled: hasSelection,
      run: ctx_ => ctx_.store().distributeSelection('h'),
    },
    {
      id: 'element.distribute.v',
      title: '垂直分布',
      enabled: hasSelection,
      run: ctx_ => ctx_.store().distributeSelection('v'),
    },

    /* ---------------- 方向键微移（保留 Shift 步进语义） ---------------- */
    {
      id: 'element.nudge',
      title: '微移选中元素',
      shortcut: [
        'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
        'Shift+ArrowUp', 'Shift+ArrowDown', 'Shift+ArrowLeft', 'Shift+ArrowRight',
      ],
      run: (ctx_, ...args) => {
        const event = args[0]
        if (!(event instanceof KeyboardEvent)) {
          return
        }
        const step = event.shiftKey ? 5 : 1
        const key = event.key.toLowerCase()
        const deltaX = key === 'arrowleft' ? -step : (key === 'arrowright' ? step : 0)
        const deltaY = key === 'arrowup' ? -step : (key === 'arrowdown' ? step : 0)
        if (deltaX !== 0 || deltaY !== 0) {
          ctx_.store().nudgeSelection(deltaX, deltaY)
        }
      },
    },
  ]

  ctx.commands.registerAll(commands)
  ctx.commands.registerAll(buildToolCommands(ctx))
}

/** 工具切换命令：从工具清单动态生成（tool.use.<id>），随元素注册表自动扩充 */
function buildToolCommands(ctx: EditorContext): CommandDefinition[] {
  return buildToolList().map(tool => ({
    id: `tool.use.${tool.id}`,
    title: `使用工具：${tool.label}`,
    shortcut: tool.shortcut,
    preventDefault: false,
    run: ctx_ => ctx_.store().setTool(tool.id),
  }))
}
