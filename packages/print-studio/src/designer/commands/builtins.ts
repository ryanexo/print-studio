import { nextTick } from 'vue'

import type {
  AlignMode,
  AlignOptions,
  SpacingDirection,
} from '../../core/align'
/**
 * 设计器内置命令全集：文件、编辑、视图、页面、数据、导出、层级与对齐等
 * 开箱即用的命令定义，经 {@link installBuiltinCommands} 安装到命令注册表，
 * 由快捷键、菜单与右键菜单统一分发。扩展注册同 id 命令可整条替换内置行为。
 */
import type { ElementDefinition } from '../../core/element-registry'
import type { EditorContext } from '../context/editor-context'
import type { DialogName, DialogState } from '../stores/types'
import type { CommandDefinition } from './types'

import { iterateElementContainers } from '../../core/document-model'
import { layerGroupKey } from '../../core/layer-groups'
import { pxToMm } from '../../core/units'
import { trans } from '../../locales/runtime'
import { CANVAS_BACKGROUND_PRESETS } from '../config/canvas-background'
import { THEME_COMMANDS, themeCommandId } from '../config/theme-commands'
import { useDocumentActions } from '../services/document-actions'
import { getStageService } from '../services/stage-service'
import { buildToolList } from '../tools'
import { installDomainCommands } from './domain-commands'
import { createPasteVariantCommands, runPaste } from './paste-commands'

/** 选区是否包含锁定元素，编辑类命令据此置灰。 */
function selectionLocked(ctx: EditorContext): boolean {
  return ctx.store().selection.hasLocked
}

const ALIGN_COMMANDS: { mode: AlignMode; title: string }[] = [
  { mode: 'left', title: 'designer.builtins.alignLeftTitle' },
  { mode: 'hcenter', title: 'designer.builtins.alignCenterTitle' },
  { mode: 'right', title: 'designer.builtins.alignRightTitle' },
  { mode: 'top', title: 'designer.builtins.alignTopTitle' },
  { mode: 'vcenter', title: 'designer.builtins.alignMiddleTitle' },
  { mode: 'bottom', title: 'designer.builtins.alignBottomTitle' },
]

const DISTRIBUTE_COMMANDS: { mode: AlignMode; title: string }[] = [
  { mode: 'left', title: 'designer.builtins.distributeLeftTitle' },
  { mode: 'hcenter', title: 'designer.builtins.distributeCenterTitle' },
  { mode: 'right', title: 'designer.builtins.distributeRightTitle' },
  { mode: 'top', title: 'designer.builtins.distributeTopTitle' },
  { mode: 'vcenter', title: 'designer.builtins.distributeMiddleTitle' },
  { mode: 'bottom', title: 'designer.builtins.distributeBottomTitle' },
]

const SPACING_COMMANDS: { direction: SpacingDirection; title: string }[] = [
  {
    direction: 'h',
    title: 'designer.builtins.distributeSpacingHorizontallyTitle',
  },
  {
    direction: 'v',
    title: 'designer.builtins.distributeSpacingVerticallyTitle',
  },
]

/** 读取对齐面板当前的对齐基准与关键对象，供对齐 / 分布命令使用 */
function readAlignPanelOptions(ctx: EditorContext): AlignOptions {
  const { target } = ctx.store().view.alignPanel
  return { keyId: ctx.store().selection.keyId ?? '', target }
}

/** 声明宿主保存和本地下载；快捷键归属随宿主保存能力与命令覆盖变化。 */
function createFileSaveCommands(ctx: EditorContext): CommandDefinition[] {
  const hasSaveHandler = () => ctx.store().document.hasSaveHandler
  const saveAsJson = () => useDocumentActions(ctx).saveAsJson()
  const shortcut = 'Ctrl+S'
  const save: CommandDefinition = {
    group: 'file',
    icon: 'download',
    id: 'file.save',
    menuItems: () => (hasSaveHandler() ? [{}] : []),
    order: 3,
    run: () => {
      if (hasSaveHandler()) {
        return ctx.store().document.save()
      }
      saveAsJson()
    },
    get shortcut() {
      return hasSaveHandler() ? shortcut : undefined
    },
    get title() {
      return trans('designer.builtins.saveTemplateTitle')
    },
  }

  return [
    save,
    {
      group: 'file',
      icon: 'download',
      id: 'file.saveAsJson',
      order: 4,
      run: saveAsJson,
      get shortcut() {
        if (!hasSaveHandler() && ctx.commands.get(save.id) === save) {
          return shortcut
        }
        return undefined
      },
      get title() {
        return trans('designer.builtins.saveAsJsonTitle')
      },
    },
  ]
}

/**
 * 安装设计器全部内置命令：菜单 / 快捷键命令、工具切换命令与领域命令，
 * 已被扩展命令占用的同 id 条目以兜底优先级注册、保持扩展覆盖。
 * 返回卸载函数，调用后按安装逆序清理，注册表还原到安装前状态。
 *
 * @example
 * ```ts
 * const dispose = installBuiltinCommands(ctx)
 * dispose() // 卸载时清理全部内置命令
 * ```
 */
export function installBuiltinCommands(ctx: EditorContext): () => void {
  const disposeDomains = installDomainCommands(ctx, true)
  const store = () => ctx.store()
  const actions = () => useDocumentActions(ctx)
  const hasSelection = () => !store().selection.isEmpty
  /** 打开区块对话框：无父会话时直接打开，父对话框会话匹配时以子弹层推入。 */
  function openBlockDialog(
    name: DialogName,
    props: Omit<DialogState, 'name'>,
    parentSessionId: unknown,
  ): void {
    const ui = store().ui
    if (parentSessionId === undefined) {
      ui.dialogs.open(name, props)
    } else if (
      ui.dialogSessionId !== 0 &&
      ui.dialogSessionId === parentSessionId
    ) {
      void ui.dialogs.push(name, props)
    }
  }

  /** 按倍率缩放画布视图：stage 控制器可用时经控制器缩放，否则直接设置 zoom。 */
  function scaleCanvas(factor: number): void {
    ctx.commands.invoke('view.setZoom', store().view.zoom * factor)
  }

  /** 平滑滚动画布容器，使指定元素整体居中于视口。 */
  function centerElements(ids: string[]): void {
    const scroll = getStageService(store()).getScrollElement()
    if (!scroll) {
      return
    }
    const elements = [
      ...scroll.querySelectorAll<HTMLElement>('[data-element-id]'),
    ].filter((element) => ids.includes(element.dataset.elementId ?? ''))
    if (!elements.length) {
      return
    }
    const rects = elements.map((element) => element.getBoundingClientRect())
    const viewport = scroll.getBoundingClientRect()
    const left = Math.min(...rects.map((rect) => rect.left))
    const right = Math.max(...rects.map((rect) => rect.right))
    const top = Math.min(...rects.map((rect) => rect.top))
    const bottom = Math.max(...rects.map((rect) => rect.bottom))
    scroll.scrollTo({
      behavior: 'smooth',
      left:
        scroll.scrollLeft + (left + right - viewport.left - viewport.right) / 2,
      top:
        scroll.scrollTop + (top + bottom - viewport.top - viewport.bottom) / 2,
    })
  }

  /** 解析命令目标元素：首参为元素 id 时按 id 取，否则取当前主选中元素。 */
  function targetNode(...args: unknown[]) {
    return typeof args[0] === 'string'
      ? store().element.get(args[0])
      : store().selection.primary
  }

  /** 解析命令目标跟随块：模板编辑态返回 undefined；首参为 id 时按 id 查找，否则取选中跟随块。 */
  function resolveFollowBlock(...args: unknown[]) {
    const editor = store()
    if (editor.template.editingId) {
      return undefined
    }

    return typeof args[0] === 'string'
      ? editor.followBlock.find(args[0])
      : editor.followBlock.selected
  }

  /** 激活指定页面并选中跟随关系涉及的元素，不主动滚动画布。 */
  function selectFollowElements(pageId: string, ids: string[]): void {
    const editor = store()
    editor.scope.activate(pageId)
    editor.selection.set([...ids])
  }

  /** 返回文档画布并定位跟随关系涉及的元素。 */
  async function locateFollowElements(
    pageId: string,
    ids: string[],
    groupId?: string,
  ): Promise<void> {
    const editor = store()
    editor.navigation.reset()
    editor.template.exitEdit()
    if (groupId) {
      editor.scope.activate(pageId)
      editor.selection.setTargets([layerGroupKey('followBlock', groupId)])
    } else {
      selectFollowElements(pageId, ids)
    }
    await nextTick()
    centerElements(ids)
  }

  /** 当前选区是否满足合并为跟随块的条件。 */
  function canJoinFollow(): boolean {
    const editor = store()
    return (
      !editor.template.editingId &&
      !editor.selection.hasLocked &&
      editor.followBlock.getJoinable(editor.selection.ids).length > 0
    )
  }

  const commands: CommandDefinition[] = [
    {
      group: 'help',
      icon: 'help',
      id: 'help.tutorials',
      order: 1,
      run: (ctx_) => ctx_.store().tutorial.open(),
      get title() {
        return trans('designer.tutorial.menuItem')
      },
    },
    /* ---------------- 文件 ---------------- */
    {
      group: 'file',
      icon: 'file',
      id: 'file.new',
      order: 1,
      run: (ctx_) => {
        const store = ctx_.store()
        const hasElements = iterateElementContainers(store.document.data).some(
          (page) => page.elements.length > 0,
        )
        if (hasElements) {
          store.ui.openDialog('new-document')
          return
        }

        return ctx_.commands.invoke('document.create')
      },
      get title() {
        return trans('designer.builtins.newDocumentTitle')
      },
    },
    {
      icon: 'sliders',
      id: 'template.pageSetup',
      run: (context, targetPageId) => {
        const editor = context.store()
        const pageId =
          typeof targetPageId === 'string'
            ? targetPageId
            : editor.template.editingPage?.id
        if (!pageId) {
          return
        }
        const template = editor.template.getByPage(pageId)
        if (!template) {
          return
        }

        if (editor.template.editingId !== template.id) {
          editor.navigation.enterTemplate(template.id)
        }
        editor.scope.activate(pageId)
        editor.ui.dialogs.open('page', { pageId })
      },
      get title() {
        return trans('designer.builtins.pageSettingsTitle')
      },
    },
    {
      group: 'file',
      icon: 'upload',
      id: 'file.open',
      order: 2,
      run: () => actions().openJson(),
      shortcut: 'Ctrl+O',
      get title() {
        return trans('designer.builtins.openDocumentTitle')
      },
    },
    ...createFileSaveCommands(ctx),
    {
      dividerBefore: true,
      group: 'page',
      icon: 'sliders',
      id: 'file.pageSetup',
      order: 10,
      run: (ctx_, ...args) =>
        ctx_
          .store()
          .ui.openDialog(
            'page',
            (args[0] as string | undefined) ?? ctx_.store().scope.active.id,
          ),
      get title() {
        return trans('designer.builtins.pageSettingsTitle')
      },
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
      get title() {
        return trans('designer.builtins.undoTitle')
      },
    },
    {
      enabled: () => store().history.canRedo,
      group: 'edit',
      icon: 'redo',
      id: 'edit.redo',
      order: 2,
      run: (ctx_) => ctx_.store().history.redo(),
      shortcut: ['Ctrl+Shift+Z', 'Ctrl+Y'],
      get title() {
        return trans('designer.builtins.redoTitle')
      },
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
      get title() {
        return trans('designer.builtins.copyTitle')
      },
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
      get title() {
        return trans('designer.builtins.cutTitle')
      },
    },
    {
      enabled: () => !store().clipboard.isEmpty,
      group: 'edit',
      icon: 'paste',
      id: 'edit.paste',
      order: 12,
      preventDefault: false,
      run: runPaste,
      shortcut: 'Ctrl+V',
      get title() {
        return trans('designer.builtins.pasteTitle')
      },
    },
    ...createPasteVariantCommands(ctx),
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
      order: 14,
      run: async (ctx_, ...args) => {
        const editor = ctx_.store()
        const nodeId = args[0]
        if (typeof nodeId === 'string') {
          editor.element.removeIds([nodeId])
          return
        }
        // 参考线优先：参考线与元素选择互斥，二者不会同时存在
        if (editor.selection.selectedGuide) {
          await ctx_.commands.execute('guide.delete')
          return
        }
        editor.element.removeSelected()
      },
      shortcut: ['Delete', 'Backspace'],
      get title() {
        return trans('designer.builtins.deleteTitle')
      },
    },
    {
      dividerBefore: true,
      group: 'edit',
      icon: 'select-all',
      id: 'edit.selectAll',
      order: 20,
      run: (ctx_) => ctx_.store().selection.all(),
      shortcut: 'Ctrl+A',
      get title() {
        return trans('designer.builtins.selectAllTitle')
      },
    },
    {
      id: 'edit.cancel',
      preventDefault: false,
      run: (ctx_) => {
        const editor = ctx_.store()
        if (editor.elementGroup.isolated) {
          editor.elementGroup.clearIsolation()
          return
        }
        if (editor.view.activeTool !== 'select') {
          editor.view.setTool('select')
          return
        }
        editor.element.cancelDraft()
        editor.selection.setEditingId(null)
        editor.selection.clear()
      },
      shortcut: 'Escape',
      get title() {
        return trans('designer.builtins.cancelTitle')
      },
    },
    {
      danger: true,
      dividerBefore: true,
      group: 'page',
      icon: 'clear',
      id: 'edit.clearPage',
      order: 40,
      run: () => actions().clearActivePage(),
      get title() {
        return trans('designer.builtins.clearPageTitle')
      },
    },
    {
      enabled: () => hasSelection() && !selectionLocked(ctx),
      group: 'edit',
      icon: 'copy',
      id: 'edit.duplicate',
      label: () => {
        const count = store().selection.ids.length
        return count > 1
          ? trans('designer.builtins.duplicateSelectionTitle', {
              count: count,
            })
          : trans('designer.builtins.duplicateTitle')
      },
      order: 13,
      run: (ctx_) => ctx_.store().element.duplicate(ctx_.store().selection.ids),
      shortcut: 'Ctrl+D',
      get title() {
        return trans('designer.builtins.duplicateTitle')
      },
    },

    /* ---------------- 视图 ---------------- */
    {
      group: 'view',
      icon: 'zoom',
      id: 'view.zoomIn',
      order: 1,
      run: () => scaleCanvas(1.25),
      shortcut: 'Ctrl+=',
      get title() {
        return trans('designer.builtins.zoomInTitle')
      },
    },
    {
      group: 'view',
      icon: 'zoom-out',
      id: 'view.zoomOut',
      order: 2,
      run: () => scaleCanvas(1 / 1.25),
      shortcut: 'Ctrl+-',
      get title() {
        return trans('designer.builtins.zoomOutTitle')
      },
    },
    {
      checked: () => store().view.settings.showRulers,
      dividerBefore: true,
      group: 'view',
      icon: 'ruler',
      id: 'view.toggleRulers',
      order: 10,
      run: (ctx_) => {
        ctx_.store().view.updateSettings({
          showRulers: !ctx_.store().view.settings.showRulers,
        })
      },
      get title() {
        return trans('designer.builtins.showRulersTitle')
      },
    },
    {
      checked: () => store().view.settings.showGrid,
      group: 'view',
      icon: 'grid',
      id: 'view.toggleGrid',
      order: 11,
      run: (ctx_) => {
        ctx_.store().view.updateSettings({
          showGrid: !ctx_.store().view.settings.showGrid,
        })
      },
      get title() {
        return trans('designer.builtins.showGridTitle')
      },
    },
    {
      checked: () => store().view.settings.showGuides,
      dividerBefore: true,
      group: 'view',
      icon: 'line',
      id: 'view.toggleGuides',
      order: 20,
      run: (ctx_) => {
        ctx_.store().view.updateSettings({
          showGuides: !ctx_.store().view.settings.showGuides,
        })
      },
      get title() {
        return trans('designer.builtins.showGuidesTitle')
      },
    },
    {
      checked: () => store().view.settings.guidesLocked,
      group: 'view',
      icon: 'lock',
      id: 'view.toggleGuidesLock',
      order: 21,
      run: (ctx_) => {
        ctx_.store().view.updateSettings({
          guidesLocked: !ctx_.store().view.settings.guidesLocked,
        })
      },
      shortcut: 'Ctrl+Alt+;',
      get title() {
        return trans('designer.builtins.lockGuidesTitle')
      },
    },
    {
      group: 'view',
      icon: 'plus',
      id: 'view.newGuide',
      order: 22,
      run: (ctx_) =>
        ctx_.store().ui.openDialog('guide', ctx_.store().scope.active?.id),
      get title() {
        return trans('designer.builtins.addGuideTitle')
      },
    },
    {
      checked: () => store().view.settings.showMargins,
      group: 'view',
      icon: 'rect',
      id: 'view.toggleMargins',
      order: 12,
      run: (ctx_) => {
        ctx_.store().view.updateSettings({
          showMargins: !ctx_.store().view.settings.showMargins,
        })
      },
      get title() {
        return trans('designer.builtins.showMarginsTitle')
      },
    },
    ...(
      [
        ['vertical', 'designer.builtins.verticalPageLayoutTitle', 'dist-v'],
        ['horizontal', 'designer.builtins.horizontalPageLayoutTitle', 'dist-h'],
        ['grid', 'designer.builtins.gridPageLayoutTitle', 'grid'],
      ] as const
    ).map(([mode, title, icon], index) => {
      return {
        checked: () => store().view.settings.pageLayoutMode === mode,
        dividerBefore: index === 0,
        group: 'view' as const,
        icon,
        id: `view.pageLayout.${mode}`,
        order: 30 + index,
        run: (ctx_: EditorContext) => {
          ctx_.store().view.updateSettings({ pageLayoutMode: mode })
        },
        get title() {
          return trans(title)
        },
      }
    }),
    {
      enabled: () => store().guide.hasAny,
      group: 'view',
      icon: 'clear',
      id: 'view.clearGuides',
      order: 23,
      run: (ctx_) => ctx_.store().guide.clear(),
      get title() {
        return trans('designer.builtins.clearGuidesTitle')
      },
    },

    ...THEME_COMMANDS.map(({ icon, mode }) => {
      return {
        checked: () => store().ui.themeMode === mode,
        icon,
        id: themeCommandId(mode),
        run: (ctx_: EditorContext) => {
          ctx_.store().ui.setThemeMode(mode)
        },
        get title() {
          return trans(`designer.theme.${mode}`)
        },
      }
    }),

    /* ---------------- 画布背景（页面外虚无区域，PS pasteboard 同款；无 group = 只进右键菜单不进顶栏） ---------------- */
    ...CANVAS_BACKGROUND_PRESETS.map((preset) => {
      return {
        checked: () => store().view.canvasBackgroundPreset === preset.id,
        get help() {
          return trans('designer.builtins.canvasBackgroundHelp')
        },
        icon: 'palette',
        id: `canvas.background.${preset.id}`,
        run: (ctx_: EditorContext) => {
          ctx_.store().view.setCanvasBackground(preset.id)
        },
        get title() {
          return preset.label
        },
      }
    }),
    {
      checked: () => store().view.canvasBackgroundPreset === 'custom',
      get help() {
        return trans('designer.builtins.customCanvasColorHelp')
      },
      // 自定义颜色：打开颜色对话框，确定后以 'custom' 预设生效
      icon: 'palette',
      id: 'canvas.background.custom',
      run: (ctx_) => ctx_.store().ui.openDialog('canvas-color'),
      get title() {
        return trans('designer.builtins.customCanvasColorTitle')
      },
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
      get title() {
        return trans('designer.builtins.deleteGuideTitle')
      },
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
      get title() {
        return trans('designer.builtins.editGuideTitle')
      },
    },

    /* ---------------- 页面 ---------------- */
    {
      group: 'page',
      icon: 'plus',
      id: 'page.add',
      order: 1,
      run: (ctx_) => ctx_.store().ui.openDialog('page'),
      get title() {
        return trans('designer.builtins.addPageTitle')
      },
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
      get title() {
        return trans('designer.builtins.duplicatePageTitle')
      },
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
      get title() {
        return trans('designer.builtins.deletePageTitle')
      },
    },
    {
      dividerBefore: true,
      group: 'page',
      icon: 'apply-template',
      id: 'page.applyTemplate',
      order: 20,
      run: (ctx_, ...args) => {
        const editor = ctx_.store()
        // 预设目标页：显式传入或当前活动页（对话框据此填起止页）
        const pageId = (args[0] as string | undefined) ?? editor.page.activeId
        ctx_.store().ui.openDialog('apply-template', pageId)
      },
      get title() {
        return trans('designer.builtins.applyTemplateTitle')
      },
    },

    {
      enabled: (...args) => {
        const editor = store()
        const pageId =
          typeof args[0] === 'string' ? args[0] : editor.page.activeId
        const page = pageId ? editor.page.get(pageId) : undefined
        return Boolean(page && editor.template.resolveFor(page))
      },
      group: 'page',
      icon: 'unlink',
      id: 'page.detachTemplate',
      order: 21,
      run: (context, ...args) => {
        const editor = context.store()
        const pageId =
          typeof args[0] === 'string' ? args[0] : editor.page.activeId
        if (pageId) {
          context.commands.invoke('template.detach', pageId)
        }
      },
      get title() {
        return trans('designer.templateBanner.detachTitle')
      },
    },

    /* ---------------- 数据 ---------------- */
    {
      enabled: () => {
        const editor = store()
        return (
          !editor.template.editingId &&
          hasSelection() &&
          !selectionLocked(ctx) &&
          editor.selection.nodes.every((node) =>
            editor.scope.active.elements.some((entry) => entry.id === node.id),
          ) &&
          editor.repeatGroup.getByElements(editor.selection.ids).length === 0 &&
          editor.followBlock.getByElements(editor.selection.ids).length === 0
        )
      },
      icon: 'link',
      id: 'data.createFollow',
      order: 4,
      run: (context, parentSessionId) => {
        const editor = context.store()
        const fromManager =
          editor.ui.activeDialog.name === 'follow-manager' &&
          editor.ui.dialogSessionId === parentSessionId
        if (
          editor.template.editingId ||
          (!fromManager &&
            (editor.selection.isEmpty || editor.selection.hasLocked))
        ) {
          return
        }
        openBlockDialog('follow', {}, parentSessionId)
      },
      get title() {
        return trans('designer.followBlock.createTitle')
      },
    },
    {
      enabled: canJoinFollow,
      icon: 'link',
      id: 'data.joinFollow',
      run: (context) => {
        if (canJoinFollow()) {
          context.store().ui.openDialog('follow-join')
        }
      },
      get title() {
        return trans('designer.followBlock.joinTitle')
      },
    },
    {
      enabled: (...args) => Boolean(resolveFollowBlock(...args)),
      icon: 'link',
      id: 'data.editFollow',
      order: 5,
      run: (_context, ...args) => {
        const block = resolveFollowBlock(...args)
        if (block) {
          openBlockDialog('follow', { groupId: block.id }, args[1])
        }
      },
      get title() {
        return trans('designer.followBlock.settingsTitle')
      },
    },
    {
      enabled: (...args) => Boolean(resolveFollowBlock(...args)),
      icon: 'unlink',
      id: 'data.removeFollow',
      order: 6,
      run: (context, ...args) => {
        const block = resolveFollowBlock(...args)
        if (block) {
          context.commands.invoke('followBlock.remove', block.id)
        }
      },
      get title() {
        return trans('designer.followBlock.removeTitle')
      },
    },
    {
      enabled: () =>
        store().followBlock.getByElements(store().selection.ids).length > 0,
      icon: 'unlink',
      id: 'data.removeFollowMembers',
      run: (context) => {
        context.commands.invoke('followBlock.removeMembers', [
          ...context.store().selection.ids,
        ])
      },
      get title() {
        return trans('designer.followBlock.removeTitle')
      },
    },
    {
      icon: 'locate',
      id: 'data.locateFollowElements',
      run: async (context, ...args) => {
        const editor = context.store()
        const pageId = String(args[0] ?? '')
        const ids = Array.isArray(args[1])
          ? args[1].filter((id): id is string => typeof id === 'string')
          : []
        if (!editor.page.get(pageId) || !ids.length) {
          return
        }
        await locateFollowElements(pageId, ids)
      },
      get title() {
        return trans('designer.repeatManager.locateLabel')
      },
    },
    {
      dividerBefore: true,
      group: 'layout',
      icon: 'link',
      id: 'data.manageFollowBlocks',
      order: 40,
      run: (context) => context.store().ui.openDialog('follow-manager'),
      get title() {
        return trans('designer.followManager.dialogTitle')
      },
    },
    {
      enabled: (...args) => Boolean(resolveFollowBlock(...args)),
      icon: 'select',
      id: 'data.selectFollow',
      run: (_context, ...args) => {
        const block = resolveFollowBlock(...args)
        if (block) {
          store().scope.activate(block.pageId)
          store().selection.setTargets([layerGroupKey('followBlock', block.id)])
        }
      },
      get title() {
        return trans('designer.followBlock.selectTitle')
      },
    },
    {
      icon: 'locate',
      id: 'data.locateFollow',
      run: async (context, ...args) => {
        const editor = context.store()
        const block = editor.followBlock.find(String(args[0] ?? ''))
        if (!block || !editor.page.get(block.pageId)) {
          return
        }
        await locateFollowElements(block.pageId, block.elementIds, block.id)
      },
      get title() {
        return trans('designer.repeatManager.locateLabel')
      },
    },
    {
      group: 'data',
      icon: 'database',
      id: 'data.manage',
      order: 1,
      run: (ctx_) => ctx_.store().ui.openDialog('datasource'),
      get title() {
        return trans('designer.builtins.dataSourcesTitle')
      },
    },
    {
      enabled: hasSelection,
      get help() {
        return trans('designer.builtins.createRepeatGroupHelp')
      },
      icon: 'loop',
      id: 'data.createRepeat',
      order: 2,
      run: (ctx_) => {
        const editor = ctx_.store()
        if (editor.selection.isEmpty) {
          editor.ui.toast(trans('designer.builtins.selectRepeatMembersHint'))
          return
        }
        const group = editor.repeatGroup.selected
        editor.ui.openDialog('repeat', undefined, group?.id)
      },
      get title() {
        return trans('designer.builtins.createRepeatGroupTitle')
      },
    },
    {
      dividerBefore: true,
      group: 'data',
      icon: 'loop',
      id: 'data.manageRepeatGroups',
      order: 3,
      run: (context) => context.store().ui.openDialog('repeat-manager'),
      get title() {
        return trans('designer.repeatManager.dialogTitle')
      },
    },
    {
      icon: 'loop',
      id: 'data.editRepeatGroup',
      run: (context, ...args) => {
        const editor = context.store()
        const groupId = typeof args[0] === 'string' ? args[0] : ''
        if (!editor.repeatGroup.find(groupId)) {
          return
        }
        openBlockDialog('repeat', { groupId }, args[1])
      },
      get title() {
        return trans('designer.builtins.repeatGroupSettingsTitle')
      },
    },
    {
      icon: 'locate',
      id: 'data.locateRepeatGroup',
      run: async (context, ...args) => {
        const editor = context.store()
        const groupId = typeof args[0] === 'string' ? args[0] : ''
        const group = editor.repeatGroup.find(groupId)
        if (!group || !editor.page.get(group.pageId)) {
          return
        }
        editor.navigation.reset()
        editor.template.exitEdit()
        editor.scope.activate(group.pageId)
        editor.selection.setTargets([layerGroupKey('repeatGroup', group.id)])
        await nextTick()
        await context.commands.execute('view.centerPages', group.pageId)
      },
      get title() {
        return trans('designer.repeatManager.locateLabel')
      },
    },
    {
      icon: 'close',
      id: 'data.removeRepeatGroup',
      run: (ctx_, ...args) =>
        ctx_.commands.invoke('repeatGroup.remove', args[0]),
      get title() {
        return trans('designer.builtins.ungroupRepeatGroupTitle')
      },
    },
    {
      danger: true,
      enabled: () => store().repeatGroup.activePageGroups.length > 0,
      icon: 'trash',
      id: 'data.removePageGroups',
      order: 20,
      run: (ctx_) => {
        const editor = ctx_.store()
        const groups = editor.repeatGroup.activePageGroups
        if (groups.length === 0) {
          editor.ui.toast(trans('designer.builtins.noRepeatGroupsHint'))
          return
        }
        for (const group of groups) {
          ctx_.commands.invoke('repeatGroup.remove', group.id)
        }
      },
      get title() {
        return trans('designer.builtins.deletePageRepeatGroupsTitle')
      },
    },

    /* ---------------- 导出 ---------------- */
    {
      dividerBefore: true,
      group: 'file',
      icon: 'eye',
      id: 'export.preview',
      order: 20,
      run: (ctx_) => ctx_.store().ui.openDialog('preview'),
      get title() {
        return trans('designer.builtins.printPreviewTitle')
      },
    },
    {
      group: 'file',
      icon: 'printer',
      id: 'export.print',
      order: 21,
      run: () => actions().printDocument(),
      shortcut: 'Ctrl+P',
      get title() {
        return trans('designer.builtins.printTitle')
      },
    },
    {
      group: 'export',
      icon: 'download',
      id: 'export.html',
      order: 10,
      run: () => actions().exportHtml(),
      get title() {
        return trans('designer.builtins.exportHtmlTitle')
      },
    },
    {
      group: 'export',
      icon: 'download',
      id: 'export.pdf',
      order: 11,
      run: () => actions().exportPdf(),
      get title() {
        return trans('designer.builtins.exportPdfTitle')
      },
    },
    {
      enabled: () =>
        store().rendering.active && store().rendering.paused === false,
      icon: 'close',
      id: 'export.pause',
      order: 12,
      run: () => actions().pauseExport(),
      get title() {
        return trans('designer.builtins.pauseExportTitle')
      },
    },
    {
      enabled: () =>
        store().rendering.active && store().rendering.paused === true,
      icon: 'refresh',
      id: 'export.resume',
      order: 13,
      run: () => actions().resumeExport(),
      get title() {
        return trans('designer.builtins.resumeExportTitle')
      },
    },
    {
      enabled: () => store().rendering.active,
      icon: 'close',
      id: 'export.cancel',
      order: 14,
      run: () => actions().cancelExport(),
      get title() {
        return trans('designer.builtins.cancelExportTitle')
      },
    },

    /* ---------------- 层级（右键菜单 + Ctrl+[ / ]） ---------------- */
    {
      enabled: () => store().selection.sameType,
      get help() {
        return trans('designer.builtins.elementSettingsHelp')
      },
      icon: 'sliders',
      id: 'element.openSettings',
      run: (ctx_) => {
        if (ctx_.store().selection.sameType) {
          ctx_.store().ui.openDialog('element')
        }
      },
      get title() {
        return trans('designer.builtins.elementSettingsTitle')
      },
    },
    {
      enabled: () => {
        const editor = store()
        return editor.selection.unlockedNodes.some((node) =>
          ctx.elements.get(node.type)?.canResetAutoSize?.(node),
        )
      },
      icon: 'refresh',
      id: 'element.resetPreviewSize',
      run: (ctx_) => {
        const editor = ctx_.store()
        const patches = editor.selection.unlockedNodes.flatMap((node) => {
          const found = editor.element.find(node.id)
          if (
            !found ||
            !ctx_.elements.get(node.type)?.canResetAutoSize?.(node)
          ) {
            return []
          }
          const measured = editor.canvas.resolve(found.page, [node], {
            resetSize: true,
            withData: true,
          })[0]
          return measured.visible &&
            Number.isFinite(measured.height) &&
            measured.height > 0
            ? [{ id: node.id, patch: { height: measured.height } }]
            : []
        })
        if (patches.length > 0) {
          editor.element.updateMany(patches)
        }
      },
      get title() {
        return trans('designer.builtins.resetPreviewSizeTitle')
      },
    },
    {
      dividerBefore: true,
      enabled: () => hasSelection() && !selectionLocked(ctx),
      group: 'layout',
      icon: 'layer-up',
      id: 'element.bringForward',
      order: 20,
      run: (ctx_) => ctx_.commands.invoke('element.reorder', 1),
      shortcut: 'Ctrl+]',
      submenu: {
        icon: 'layers',
        id: 'layer',
        get label() {
          return trans('designer.menuBar.layerSubmenu')
        },
      },
      get title() {
        return trans('designer.builtins.bringForwardTitle')
      },
    },
    {
      enabled: () => hasSelection() && !selectionLocked(ctx),
      group: 'layout',
      icon: 'layer-down',
      id: 'element.sendBackward',
      order: 21,
      run: (ctx_) => ctx_.commands.invoke('element.reorder', -1),
      shortcut: 'Ctrl+[',
      submenu: {
        icon: 'layers',
        id: 'layer',
        get label() {
          return trans('designer.menuBar.layerSubmenu')
        },
      },
      get title() {
        return trans('designer.builtins.sendBackwardTitle')
      },
    },
    {
      enabled: () => hasSelection() && !selectionLocked(ctx),
      group: 'layout',
      icon: 'front',
      id: 'element.bringFront',
      order: 22,
      run: (ctx_) => ctx_.commands.invoke('element.sendTo', 'front'),
      submenu: {
        icon: 'layers',
        id: 'layer',
        get label() {
          return trans('designer.menuBar.layerSubmenu')
        },
      },
      get title() {
        return trans('designer.builtins.bringToFrontTitle')
      },
    },
    {
      enabled: () => hasSelection() && !selectionLocked(ctx),
      group: 'layout',
      icon: 'back',
      id: 'element.sendBack',
      order: 23,
      run: (ctx_) => ctx_.commands.invoke('element.sendTo', 'back'),
      submenu: {
        icon: 'layers',
        id: 'layer',
        get label() {
          return trans('designer.menuBar.layerSubmenu')
        },
      },
      get title() {
        return trans('designer.builtins.sendToBackTitle')
      },
    },

    /* ---------------- 关键对象（对齐基准） ---------------- */
    {
      dividerBefore: true,
      enabled: (id) => {
        const { units } = store().selection
        return (
          units.length > 1 &&
          (id === undefined || units.some((unit) => unit.id === id))
        )
      },
      group: 'layout',
      icon: 'key-object',
      id: 'element.setKeyObject',
      order: 23.5,
      run: (ctx_, ...args) => {
        const editor = ctx_.store()
        const { units } = editor.selection
        const id = typeof args[0] === 'string' ? args[0] : units[0]?.id
        if (units.length > 1 && id && units.some((unit) => unit.id === id)) {
          editor.selection.setKeyId(id)
          editor.view.updateAlignPanel({ target: 'key' })
        }
      },
      get title() {
        return trans('designer.builtins.setKeyObjectTitle')
      },
    },
    {
      enabled: () => store().selection.keyId !== null,
      group: 'layout',
      icon: 'clear',
      id: 'element.clearKeyObject',
      order: 23.6,
      run: (ctx_) => {
        ctx_.store().selection.setKeyId(null)
      },
      get title() {
        return trans('designer.builtins.clearKeyObjectTitle')
      },
    },

    /* ---------------- 图层组 ---------------- */
    {
      dividerBefore: true,
      enabled: hasSelection,
      group: 'layout',
      icon: 'folder',
      id: 'element.group',
      order: 24,
      run: (ctx_) => {
        ctx_.store().elementGroup.create()
      },
      shortcut: 'Ctrl+G',
      submenu: {
        icon: 'folder',
        id: 'group',
        get label() {
          return trans('designer.menuBar.groupSubmenu')
        },
      },
      get title() {
        return trans('designer.builtins.groupTitle')
      },
    },
    {
      enabled: () =>
        store().selection.groups.length === 1 ||
        store().elementGroup.selected !== null,
      group: 'layout',
      icon: 'folder-open',
      id: 'element.ungroup',
      order: 25,
      run: (ctx_) => {
        const editor = ctx_.store()
        if (editor.selection.groups.length === 1) {
          editor.elementGroup.dissolve(editor.selection.groups[0].id)
          return
        }
        const target = editor.elementGroup.selected
        if (target) {
          ctx_.store().elementGroup.ungroup(target.id)
        }
      },
      shortcut: 'Ctrl+Shift+G',
      submenu: {
        icon: 'folder',
        id: 'group',
        get label() {
          return trans('designer.menuBar.groupSubmenu')
        },
      },
      get title() {
        return trans('designer.builtins.ungroupTitle')
      },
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
      get title() {
        return trans('designer.builtins.renameTitle')
      },
    },
    {
      enabled: hasSelection,
      icon: (...args) => (targetNode(...args)?.locked ? 'unlock' : 'lock'),
      id: 'element.toggleLock',
      label: (...args) =>
        targetNode(...args)?.locked
          ? trans('designer.builtins.unlockTitle')
          : trans('designer.builtins.lockTitle'),
      run: (ctx_, ...args) => {
        const editor = ctx_.store()
        const id =
          (args[0] as string | undefined) ?? editor.selection.primary?.id
        if (id) {
          editor.element.toggleFlag(id, 'locked')
        }
      },
      get title() {
        return trans('designer.builtins.toggleLockTitle')
      },
    },
    {
      enabled: hasSelection,
      icon: (...args) => (targetNode(...args)?.visible ? 'eye-off' : 'eye'),
      id: 'element.toggleVisibility',
      label: (...args) =>
        targetNode(...args)?.visible
          ? trans('designer.layersPanel.hideLabel')
          : trans('designer.layersPanel.showLabel'),
      run: (ctx_, ...args) => {
        const editor = ctx_.store()
        const id =
          (args[0] as string | undefined) ?? editor.selection.primary?.id
        if (id) {
          editor.element.toggleFlag(id, 'visible')
        }
      },
      get title() {
        return trans('designer.builtins.hideTitle')
      },
    },

    /* ---------------- 对齐、分布对象与分布间距（Illustrator Align 面板） ---------------- */
    ...ALIGN_COMMANDS.map(({ mode, title }, index) => {
      return {
        enabled: hasSelection,
        group: 'layout' as const,
        icon: `align-${mode}`,
        id: `element.align.${mode}`,
        order: 1 + index,
        run: (ctx_: EditorContext, options?: unknown) =>
          ctx_.commands.invoke('element.align', mode, {
            ...readAlignPanelOptions(ctx_),
            ...(typeof options === 'object' && options ? options : {}),
          }),
        submenu: {
          icon: 'align-left',
          id: 'align',
          get label() {
            return trans('designer.menuBar.alignSubmenu')
          },
        },
        get title() {
          return trans('designer.builtins.alignElementsTitle', {
            alignment: trans(title),
          })
        },
      }
    }),
    ...DISTRIBUTE_COMMANDS.map(({ mode, title }, index) => {
      return {
        dividerBefore: index === 0,
        enabled: hasSelection,
        group: 'layout' as const,
        icon: `dist-${mode}`,
        id: `element.distribute.${mode}`,
        order: 10 + index,
        run: (ctx_: EditorContext) =>
          ctx_.commands.invoke(
            'element.distribute',
            mode,
            readAlignPanelOptions(ctx_),
          ),
        submenu: {
          icon: 'dist-h',
          id: 'distribute',
          get label() {
            return trans('designer.menuBar.distributeSubmenu')
          },
        },
        get title() {
          return trans(title)
        },
      }
    }),
    ...SPACING_COMMANDS.map(({ direction, title }, index) => {
      return {
        dividerBefore: index === 0,
        enabled: hasSelection,
        group: 'layout' as const,
        icon: `space-${direction}`,
        id: `element.distributeSpacing.${direction}`,
        order: 20 + index,
        run: (ctx_: EditorContext) =>
          ctx_.commands.invoke('element.distributeSpacing', direction, {
            ...readAlignPanelOptions(ctx_),
            spacing: ctx_.store().view.alignPanel.spacing,
          }),
        submenu: {
          icon: 'dist-h',
          id: 'distribute',
          get label() {
            return trans('designer.menuBar.distributeSubmenu')
          },
        },
        get title() {
          return trans(title)
        },
      }
    }),

    /* ---------------- 方向键微移（保留 Shift 步进语义） ---------------- */
    {
      id: 'element.nudge',
      run: (ctx_, ...args) => {
        const event = args[0]
        if (typeof event === 'number' && typeof args[1] === 'number') {
          ctx_.store().element.nudge(event, args[1])
          return
        }
        if (!(event instanceof KeyboardEvent)) {
          return
        }
        const step = pxToMm(event.shiftKey ? 5 : 1, ctx_.store().view.zoom)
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
      get title() {
        return trans('designer.builtins.nudgeSelectionTitle')
      },
    },
  ]

  const pluginCommandIds = new Set(
    [
      'designer.commands',
      'designer.menu',
      'designer.commands.override',
    ].flatMap((point) => {
      return ctx.extensions
        .list<{ id: string }>(point)
        .map((entry) => entry.value.id)
    }),
  )
  const disposeCommands = ctx.commands.registerScoped(
    commands.filter((command) => !pluginCommandIds.has(command.id)),
  )
  const disposeFallbacks = ctx.commands.registerFallbackScoped(
    commands.filter((command) => pluginCommandIds.has(command.id)),
  )
  const disposeTools = installToolCommands(ctx)

  return () => {
    disposeTools()
    disposeCommands()
    disposeFallbacks()
    disposeDomains()
  }
}

/**
 * 为每个已注册工具安装 `tool.use.<工具id>` 切换命令（声明工具的快捷键），
 * 并随元素注册表变化同步增删；命令以兜底优先级注册，扩展覆盖不受影响。
 * 返回卸载函数。
 */
function installToolCommands(ctx: EditorContext): () => void {
  const owned = new Map<
    string,
    { definition: ElementDefinition | undefined; release: () => void }
  >()

  function sync(): void {
    const tools = buildToolList(ctx.elements)
    const ids = new Set(tools.map((tool) => `tool.use.${tool.id}`))
    for (const [id, entry] of owned) {
      if (!ids.has(id)) {
        entry.release()
        owned.delete(id)
        if (`tool.use.${ctx.store().view.activeTool}` === id) {
          ctx.store().view.setTool('select')
        }
      }
    }
    for (const tool of tools) {
      const id = `tool.use.${tool.id}`
      const definition = tool.elementType
        ? ctx.elements.get(tool.elementType)
        : undefined
      const entry = owned.get(id)
      if (entry && entry.definition === definition) {
        continue
      }
      entry?.release()
      const release = ctx.commands.registerFallbackScoped([
        {
          id,
          preventDefault: false,
          run: (context) => context.store().view.setTool(tool.id),
          shortcut: tool.shortcut,
          get title() {
            return trans('designer.builtins.useToolTitle', {
              toolName: tool.label,
            })
          },
          tool,
        },
      ])
      owned.set(id, { definition, release })
    }
  }

  sync()
  const unsubscribe = ctx.events.on('elements:changed', sync)
  return () => {
    unsubscribe()
    for (const entry of owned.values()) {
      entry.release()
    }
  }
}
