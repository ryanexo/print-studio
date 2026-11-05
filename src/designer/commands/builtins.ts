/**
 * 内置命令全集：与既有快捷键 / 菜单行为逐条对应（1:1 迁移）。
 * 设计器外壳（designer-shell）不再硬编码任何按键或菜单动作——
 * 全部经命令注册表分发，扩展可注册同 id 命令整条替换内置行为。
 *
 * 快捷键触发行为保持：preventDefault 仅在原有调用了 preventDefault 的按键上生效；
 * 复制/剪切/粘贴、工具字母键、Esc 放行浏览器默认行为（preventDefault: false）。
 */

import type { CommandDefinition } from '@/designer/commands/types'
import type { EditorContext } from '@/designer/context/editor-context'

import { clamp } from '@/core/units'
import { useDocumentActions } from '@/designer/services/document-actions'
import { getStageController } from '@/designer/services/stage-service'
import { buildToolList } from '@/designer/tools'
import { CANVAS_BACKGROUND_PRESETS } from '@/designer/ui/canvas-background'

/** 选区谓词：与原菜单禁用逻辑一致 */
function selectionLocked(ctx: EditorContext): boolean {
  return ctx.store().selection.hasLocked
}

export function installBuiltinCommands(ctx: EditorContext): () => void {
  const store = () => ctx.store()
  const actions = () => useDocumentActions(ctx)
  const hasSelection = () => !store().selection.isEmpty

  const commands: CommandDefinition[] = [
    /* ---------------- 文件 ---------------- */
    {
      group: 'file',
      icon: 'file',
      id: 'file.new',
      order: 1,
      run: (ctx_) => ctx_.store().document.create(),
      title: '新建文档',
    },
    {
      group: 'file',
      icon: 'upload',
      id: 'file.open',
      order: 2,
      run: () => actions().openJson(),
      shortcut: 'Ctrl+O',
      title: '打开 JSON…',
    },
    {
      group: 'file',
      icon: 'download',
      id: 'file.save',
      order: 3,
      run: () => actions().saveJson(),
      shortcut: 'Ctrl+S',
      title: '保存 JSON',
    },
    {
      dividerBefore: true,
      group: 'file',
      icon: 'sliders',
      id: 'file.pageSetup',
      order: 10,
      run: (ctx_, ...args) =>
        ctx_
          .store()
          .ui.openDialog(
            'page',
            (args[0] as string | undefined) ?? ctx_.store().page.activeId,
          ),
      title: '页面设置…',
    },

    /* ---------------- 编辑 ---------------- */
    {
      enabled: () => store().history.canUndo,
      group: 'edit',
      icon: 'undo',
      id: 'edit.undo',
      order: 1,
      run: (ctx_) => ctx_.store().history.undo(),
      shortcut: 'Ctrl+Z',
      title: '撤销',
    },
    {
      enabled: () => store().history.canRedo,
      group: 'edit',
      icon: 'redo',
      id: 'edit.redo',
      order: 2,
      run: (ctx_) => ctx_.store().history.redo(),
      shortcut: ['Ctrl+Shift+Z', 'Ctrl+Y'],
      title: '重做',
    },
    {
      dividerBefore: true,
      enabled: hasSelection,
      group: 'edit',
      icon: 'copy',
      id: 'edit.copy',
      order: 10,
      preventDefault: false,
      run: (ctx_) => ctx_.store().clipboard.copy(),
      shortcut: 'Ctrl+C',
      title: '复制',
    },
    {
      enabled: hasSelection,
      group: 'edit',
      icon: 'cut',
      id: 'edit.cut',
      order: 11,
      preventDefault: false,
      run: (ctx_) => ctx_.store().clipboard.cut(),
      shortcut: 'Ctrl+X',
      title: '剪切',
    },
    {
      enabled: () => !store().clipboard.isEmpty,
      group: 'edit',
      icon: 'paste',
      id: 'edit.paste',
      order: 12,
      preventDefault: false,
      run: (ctx_) => ctx_.store().clipboard.paste(),
      shortcut: 'Ctrl+V',
      title: '粘贴',
    },
    {
      danger: true,
      // 选中参考线时同样可删（同 PS：选中参考线按 Delete），锁定参考线除外
      enabled: () => {
        const editor = store()
        if (editor.selection.selectedGuide) {
          return !editor.view.settings.guidesLocked
        }
        return hasSelection() && !selectionLocked(ctx)
      },
      group: 'edit',
      icon: 'trash',
      id: 'edit.delete',
      order: 13,
      run: (ctx_, ...args) => {
        const editor = ctx_.store()
        const nodeId = args[0]
        if (typeof nodeId === 'string') {
          editor.element.removeIds([nodeId])
          return
        }
        // 参考线优先：参考线与元素选择互斥，二者不会同时存在
        if (editor.selection.selectedGuide) {
          void ctx_.commands.execute('guide.delete')
          return
        }
        editor.element.removeSelected()
      },
      shortcut: ['Delete', 'Backspace'],
      title: '删除',
    },
    {
      group: 'edit',
      id: 'edit.selectAll',
      order: 14,
      run: (ctx_) => ctx_.store().selection.all(),
      shortcut: 'Ctrl+A',
      title: '全选',
    },
    {
      id: 'edit.cancel',
      preventDefault: false,
      run: (ctx_) => {
        const editor = ctx_.store()
        if (editor.view.activeTool !== 'select') {
          editor.view.setTool('select')
          return
        }
        editor.element.cancelDraft()
        editor.selection.setEditingId(null)
        editor.selection.clear()
      },
      shortcut: 'Escape',
      title: '取消 / 返回选择工具',
    },
    {
      danger: true,
      dividerBefore: true,
      group: 'edit',
      id: 'edit.clearPage',
      order: 20,
      run: () => actions().clearActivePage(),
      title: '清空当前页面',
    },
    {
      enabled: () => hasSelection() && !selectionLocked(ctx),
      icon: 'copy',
      id: 'edit.duplicate',
      label: () => {
        const count = store().selection.ids.length
        return count > 1 ? `复制 ${count} 个元素` : '创建副本'
      },
      run: (ctx_) => ctx_.store().element.duplicate(ctx_.store().selection.ids),
      shortcut: 'Ctrl+D',
      title: '创建副本',
    },

    /* ---------------- 视图 ---------------- */
    {
      group: 'view',
      id: 'view.zoomIn',
      order: 1,
      run: (ctx_) =>
        ctx_
          .store()
          .view.setZoom(clamp(ctx_.store().view.zoom * 1.25, 0.05, 8)),
      shortcut: 'Ctrl+=',
      title: '放大',
    },
    {
      group: 'view',
      id: 'view.zoomOut',
      order: 2,
      run: (ctx_) =>
        ctx_
          .store()
          .view.setZoom(clamp(ctx_.store().view.zoom / 1.25, 0.05, 8)),
      shortcut: 'Ctrl+-',
      title: '缩小',
    },
    {
      group: 'view',
      icon: 'fit',
      id: 'view.zoomFit',
      order: 3,
      run: () => getStageController()?.fitToViewport(),
      shortcut: 'Ctrl+0',
      title: '适应窗口',
    },
    {
      group: 'view',
      id: 'view.zoomActual',
      order: 4,
      run: (ctx_) => ctx_.store().view.setZoom(1),
      shortcut: 'Ctrl+1',
      title: '实际大小',
    },
    {
      group: 'view',
      help: '把指定页面滚回视口中央（不改变缩放）',
      icon: 'locate',
      // 带参命令：args = [pageId]；缺省定位当前页（视图菜单与画布定位按钮共用）
      id: 'view.centerPages',
      order: 5,
      run: (ctx_, ...args) => {
        const pageId = args[0] as string | undefined
        const page = pageId
          ? ctx_.store().page.get(pageId)
          : ctx_.store().page.active
        if (page) {
          getStageController()?.centerPages(page)
        }
      },
      title: '定位画布',
    },
    {
      checked: () => store().view.settings.showRulers,
      dividerBefore: true,
      group: 'view',
      id: 'view.toggleRulers',
      order: 10,
      run: (ctx_) => {
        ctx_.store().view.updateSettings({
          showRulers: !ctx_.store().view.settings.showRulers,
        })
      },
      title: '显示标尺',
    },
    {
      checked: () => store().view.settings.showGrid,
      group: 'view',
      id: 'view.toggleGrid',
      order: 11,
      run: (ctx_) => {
        ctx_.store().view.updateSettings({
          showGrid: !ctx_.store().view.settings.showGrid,
        })
      },
      title: '显示网格',
    },
    {
      checked: () => store().view.settings.showGuides,
      group: 'view',
      id: 'view.toggleGuides',
      order: 12,
      run: (ctx_) => {
        ctx_.store().view.updateSettings({
          showGuides: !ctx_.store().view.settings.showGuides,
        })
      },
      title: '显示参考线',
    },
    {
      checked: () => store().view.settings.guidesLocked,
      group: 'view',
      id: 'view.toggleGuidesLock',
      order: 13,
      run: (ctx_) => {
        ctx_.store().view.updateSettings({
          guidesLocked: !ctx_.store().view.settings.guidesLocked,
        })
      },
      shortcut: 'Ctrl+Alt+;',
      title: '锁定参考线',
    },
    {
      group: 'view',
      id: 'view.newGuide',
      order: 14,
      run: (ctx_) =>
        ctx_.store().ui.openDialog('guide', ctx_.store().page.activeId),
      title: '新建参考线…',
    },
    ...(
      [
        ['vertical', '页面排列：纵向'],
        ['horizontal', '页面排列：横向'],
        ['grid', '页面排列：网格'],
      ] as const
    ).map(([mode, title], index) => {
      return {
        checked: () => store().view.settings.pageLayoutMode === mode,
        dividerBefore: index === 0,
        group: 'view' as const,
        id: `view.pageLayout.${mode}`,
        order: 15 + index,
        run: (ctx_: EditorContext) => {
          ctx_.store().view.updateSettings({ pageLayoutMode: mode })
        },
        title,
      }
    }),
    {
      dividerBefore: true,
      enabled: () => store().guide.hasAny,
      group: 'view',
      id: 'view.clearGuides',
      order: 20,
      run: (ctx_) => ctx_.store().guide.clear(),
      title: '清除参考线',
    },

    /* ---------------- 画布背景（页面外虚无区域，PS pasteboard 同款；无 group = 只进右键菜单不进顶栏） ---------------- */
    ...CANVAS_BACKGROUND_PRESETS.map((preset) => {
      return {
        checked: () => store().view.canvasBackgroundPreset === preset.id,
        help: '画布背景色：页面外的虚无区域（同 PS pasteboard 右键菜单）',
        id: `canvas.background.${preset.id}`,
        run: (ctx_: EditorContext) => {
          ctx_.store().view.setCanvasBackground(preset.id)
        },
        title: preset.label,
      }
    }),
    {
      checked: () => store().view.canvasBackgroundPreset === 'custom',
      help: '打开自定义画布颜色对话框',
      // 自定义颜色：打开颜色对话框，确定后以 'custom' 预设生效
      id: 'canvas.background.custom',
      run: (ctx_) => ctx_.store().ui.openDialog('canvas-color'),
      title: '自定义颜色…',
    },

    /* ---------------- 参考线单条操作（右键菜单 / Delete 键，带参命令） ---------------- */
    {
      danger: true,
      icon: 'trash',
      // 删除单条参考线：args = [pageId, guideId]；缺省时删除当前选中的参考线
      //（edit.delete 在参考线选中时转发到这里，替换本命令即可整体改掉两条路径）
      id: 'guide.delete',
      run: (ctx_, ...args) => {
        const editor = ctx_.store()
        const [pageId, guideId] = args as [
          string | undefined,
          string | undefined,
        ]
        const selected = editor.selection.selectedGuide
        let target: null | { guideId: string; pageId: string } = null
        if (pageId && guideId) {
          target = { guideId, pageId }
        } else if (selected) {
          target = { guideId: selected.guide.id, pageId: selected.page.id }
        }
        if (!target) {
          return
        }
        editor.guide.remove(target.pageId, target.guideId)
        editor.selection.selectGuide(null)
      },
      title: '删除参考线',
    },
    {
      icon: 'sliders',
      // 编辑单条参考线精确位置：args = [pageId, guideId]（同双击参考线）
      id: 'guide.edit',
      run: (ctx_, ...args) => {
        const [pageId, guideId] = args as [
          string | undefined,
          string | undefined,
        ]
        ctx_.store().ui.openDialog('guide', pageId, undefined, guideId)
      },
      title: '编辑参考线位置…',
    },

    /* ---------------- 页面 ---------------- */
    {
      group: 'page',
      icon: 'plus',
      id: 'page.add',
      order: 1,
      run: (ctx_) => ctx_.store().ui.openDialog('page'),
      title: '添加页面…',
    },
    {
      group: 'page',
      icon: 'copy',
      id: 'page.copy',
      order: 2,
      run: (ctx_, ...args) => {
        const editor = ctx_.store()
        const pageId = (args[0] as string | undefined) ?? editor.page.activeId
        if (pageId) {
          editor.page.copy(pageId)
        }
      },
      title: '复制当前页',
    },
    {
      danger: true,
      enabled: () => store().page.canRemove,
      group: 'page',
      icon: 'trash',
      id: 'page.remove',
      order: 3,
      run: (ctx_, ...args) => {
        const editor = ctx_.store()
        const pageId = (args[0] as string | undefined) ?? editor.page.activeId
        if (pageId) {
          editor.page.remove(pageId)
        }
      },
      title: '删除当前页',
    },

    /* ---------------- 数据 ---------------- */
    {
      group: 'data',
      icon: 'database',
      id: 'data.manage',
      order: 1,
      run: (ctx_) => ctx_.store().ui.openDialog('datasource'),
      title: '数据源管理…',
    },
    {
      group: 'data',
      help: '把选中元素定义为循环区块，打印时按数组逐项生成副本',
      icon: 'loop',
      id: 'data.createRepeat',
      order: 2,
      run: (ctx_) => {
        const editor = ctx_.store()
        if (editor.selection.isEmpty) {
          editor.ui.toast(
            '请先在画布选中要组合的元素（可 Ctrl 多选），再执行此操作',
          )
          return
        }
        editor.ui.openDialog('repeat')
      },
      title: '组合为循环区块…',
    },
    {
      icon: 'loop',
      // 带参命令：动态菜单（循环区块列表）与右键菜单调用，execute('data.editRepeatGroup', groupId)
      id: 'data.editRepeatGroup',
      run: (ctx_, ...args) =>
        ctx_
          .store()
          .ui.openDialog('repeat', undefined, args[0] as string | undefined),
      title: '循环区块设置…',
    },
    {
      icon: 'close',
      id: 'data.removeRepeatGroup',
      run: (ctx_, ...args) =>
        ctx_.store().repeatGroup.remove(args[0] as string),
      title: '解除循环区块',
    },
    {
      danger: true,
      enabled: () => store().repeatGroup.activePageGroups.length > 0,
      group: 'data',
      icon: 'trash',
      id: 'data.removePageGroups',
      order: 20,
      run: (ctx_) => {
        const editor = ctx_.store()
        const groups = editor.repeatGroup.activePageGroups
        if (groups.length === 0) {
          editor.ui.toast('当前页没有循环区块')
          return
        }
        for (const group of groups) {
          editor.repeatGroup.remove(group.id)
        }
      },
      title: '删除当前页循环区块',
    },

    /* ---------------- 导出 ---------------- */
    {
      group: 'export',
      icon: 'eye',
      id: 'export.preview',
      order: 1,
      run: (ctx_) => ctx_.store().ui.openDialog('preview'),
      title: '打印预览…',
    },
    {
      group: 'export',
      icon: 'printer',
      id: 'export.print',
      order: 2,
      run: () => actions().printDocument(),
      shortcut: 'Ctrl+P',
      title: '打印',
    },
    {
      dividerBefore: true,
      group: 'export',
      icon: 'download',
      id: 'export.html',
      order: 10,
      run: () => actions().exportHtml(),
      title: '导出 HTML',
    },
    {
      group: 'export',
      icon: 'download',
      id: 'export.pdf',
      order: 11,
      run: () => actions().exportPdf(),
      title: '导出 PDF',
    },

    /* ---------------- 层级（右键菜单 + Ctrl+[ / ]） ---------------- */
    {
      enabled: hasSelection,
      help: '在独立弹窗中集中调整元素属性与样式',
      icon: 'sliders',
      id: 'element.openSettings',
      run: (ctx_) => ctx_.store().ui.openDialog('element'),
      title: '元素设置…',
    },
    {
      enabled: () => hasSelection() && !selectionLocked(ctx),
      icon: 'layer-up',
      id: 'element.bringForward',
      run: (ctx_) => ctx_.store().element.reorder(1),
      shortcut: 'Ctrl+]',
      title: '上移一层',
    },
    {
      enabled: () => hasSelection() && !selectionLocked(ctx),
      icon: 'layer-down',
      id: 'element.sendBackward',
      run: (ctx_) => ctx_.store().element.reorder(-1),
      shortcut: 'Ctrl+[',
      title: '下移一层',
    },
    {
      enabled: () => hasSelection() && !selectionLocked(ctx),
      icon: 'front',
      id: 'element.bringFront',
      run: (ctx_) => ctx_.store().element.sendTo('front'),
      title: '置于顶层',
    },
    {
      enabled: () => hasSelection() && !selectionLocked(ctx),
      icon: 'back',
      id: 'element.sendBack',
      run: (ctx_) => ctx_.store().element.sendTo('back'),
      title: '置于底层',
    },

    /* ---------------- 元素旗标（右键菜单） ---------------- */
    {
      enabled: hasSelection,
      icon: 'rename',
      id: 'element.rename',
      run: (context, ...args) => {
        const id =
          (args[0] as string | undefined) ?? context.getSelection().primary?.id
        if (id) {
          context.store().selection.setRenamingId(id)
        }
      },
      title: '重命名',
    },
    {
      enabled: hasSelection,
      icon: () => (store().selection.primary?.locked ? 'unlock' : 'lock'),
      id: 'element.toggleLock',
      label: () => (store().selection.primary?.locked ? '解锁' : '锁定'),
      run: (ctx_, ...args) => {
        const editor = ctx_.store()
        const id =
          (args[0] as string | undefined) ?? editor.selection.primary?.id
        if (id) {
          editor.element.toggleFlag(id, 'locked')
        }
      },
      title: '锁定 / 解锁',
    },
    {
      enabled: hasSelection,
      icon: 'eye-off',
      id: 'element.toggleVisibility',
      run: (ctx_, ...args) => {
        const editor = ctx_.store()
        const id =
          (args[0] as string | undefined) ?? editor.selection.primary?.id
        if (id) {
          editor.element.toggleFlag(id, 'visible')
        }
      },
      title: '隐藏',
    },

    /* ---------------- 对齐与分布（编程调用 / 扩展入口） ---------------- */
    ...(
      [
        ['left', '左对齐'],
        ['hcenter', '水平居中'],
        ['right', '右对齐'],
        ['top', '顶对齐'],
        ['vcenter', '垂直居中'],
        ['bottom', '底对齐'],
      ] as const
    ).map(([mode, title]) => {
      return {
        enabled: hasSelection,
        id: `element.align.${mode}`,
        run: (ctx_: EditorContext) => ctx_.store().element.align(mode),
        title: `对齐：${title}`,
      }
    }),
    {
      enabled: hasSelection,
      id: 'element.distribute.h',
      run: (ctx_) => ctx_.store().element.distribute('h'),
      title: '水平分布',
    },
    {
      enabled: hasSelection,
      id: 'element.distribute.v',
      run: (ctx_) => ctx_.store().element.distribute('v'),
      title: '垂直分布',
    },

    /* ---------------- 方向键微移（保留 Shift 步进语义） ---------------- */
    {
      id: 'element.nudge',
      run: (ctx_, ...args) => {
        const event = args[0]
        if (!(event instanceof KeyboardEvent)) {
          return
        }
        const step = event.shiftKey ? 5 : 1
        const key = event.key.toLowerCase()
        const offsets: Record<string, { x: number; y: number }> = {
          arrowdown: { x: 0, y: step },
          arrowleft: { x: -step, y: 0 },
          arrowright: { x: step, y: 0 },
          arrowup: { x: 0, y: -step },
        }
        const { x: deltaX = 0, y: deltaY = 0 } = offsets[key] ?? {}
        if (deltaX !== 0 || deltaY !== 0) {
          ctx_.store().element.nudge(deltaX, deltaY)
        }
      },
      shortcut: [
        'ArrowUp',
        'ArrowDown',
        'ArrowLeft',
        'ArrowRight',
        'Shift+ArrowUp',
        'Shift+ArrowDown',
        'Shift+ArrowLeft',
        'Shift+ArrowRight',
      ],
      title: '微移选中元素',
    },
  ]

  const definitions = [...commands, ...buildToolCommands(ctx)]
  const previous = new Map(
    definitions.map((command) => {
      return [command.id, ctx.commands.get(command.id)]
    }),
  )
  ctx.commands.registerAll(definitions)

  return () => {
    for (const command of definitions) {
      if (ctx.commands.get(command.id) !== command) {
        continue
      }
      const original = previous.get(command.id)
      if (original) {
        ctx.commands.register(original)
      } else {
        ctx.commands.unregister(command.id)
      }
    }
  }
}

/** 工具切换命令：从工具清单动态生成（tool.use.<id>），随元素注册表自动扩充 */
function buildToolCommands(_ctx: EditorContext): CommandDefinition[] {
  return buildToolList().map((tool) => {
    return {
      id: `tool.use.${tool.id}`,
      preventDefault: false,
      run: (ctx_) => ctx_.store().view.setTool(tool.id),
      shortcut: tool.shortcut,
      title: `使用工具：${tool.label}`,
    }
  })
}
