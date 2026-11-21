<script setup lang="ts">
import { useEventListener } from '@vueuse/core'
import { computed, onMounted, onScopeDispose } from 'vue'

import type { CommandGroup } from '@/designer/commands/types'

import { ErrorBoundary } from '@/components/error-fallback'
import { describeError } from '@/core/errors'
import { buildCommandMenuItems } from '@/designer/commands/menu-adapter'
import { COMMAND_GROUP_LABELS } from '@/designer/commands/types'
import { useCommandShortcuts } from '@/designer/commands/use-command-shortcuts'
import { useTheme } from '@/designer/composables/use-theme'
import { useEditorContext } from '@/designer/context/editor-context'
import { guardDocumentUnload } from '@/designer/services/document-unload-guard'
import { trans } from '@/locales/runtime'

import MenuBar from './bars/menu-bar.vue'
import OptionsBar from './bars/options-bar.vue'
import ToolBar from './bars/tool-bar.vue'
import ApplyTemplateDialog from './dialogs/apply-template-dialog.vue'
import CanvasColorDialog from './dialogs/canvas-color-dialog.vue'
import DataSourceDialog from './dialogs/data-source-dialog.vue'
import DialogSessionHost from './dialogs/dialog-session-host.vue'
import ElementDialog from './dialogs/element-dialog.vue'
import ExportProgressDialog from './dialogs/export-progress-dialog.vue'
import FollowDialog from './dialogs/follow-dialog.vue'
import FollowManagerDialog from './dialogs/follow-manager-dialog.vue'
import GuideDialog from './dialogs/guide-dialog.vue'
import NewDocumentDialog from './dialogs/new-document-dialog.vue'
import PageDialog from './dialogs/page-dialog.vue'
import PreviewDialog from './dialogs/preview-dialog.vue'
import RepeatDialog from './dialogs/repeat-dialog.vue'
import RepeatManagerDialog from './dialogs/repeat-manager-dialog.vue'
import TemplateLibraryDialog from './dialogs/template-library-dialog.vue'
import TutorialDialog from './dialogs/tutorial-dialog.vue'
import InfoBar from './panels/info-bar.vue'
import PanelDock from './panels/panel-dock.vue'
import StatusHints from './panels/status-hints.vue'
import CanvasStage from './stage/canvas-stage.vue'
import ContextMenu from './ui/context-menu.vue'
import ExtensionSlot from './ui/extension-slot.vue'
import FallbackBlock from './ui/fallback-block.vue'
import ToastHost from './ui/toast-host.vue'

const ctx = useEditorContext()
const props = withDefaults(
  defineProps<{
    infoBar?: boolean
    menuBar?: boolean
    optionsBar?: boolean
    panels?: boolean
    toolBar?: boolean
  }>(),
  {
    infoBar: true,
    menuBar: true,
    optionsBar: true,
    panels: true,
    toolBar: true,
  },
)
const { commands, errors } = ctx

/* ---------------- 顶部菜单（由命令注册表驱动，扩展注册命令即自动入菜单） ---------------- */

const MENU_GROUP_ORDER: CommandGroup[] = [
  'file',
  'edit',
  'page',
  'layout',
  'data',
  'view',
  'export',
  'help',
]
const MENU_GROUP_ICONS: Record<CommandGroup, string> = {
  data: 'database',
  edit: 'rename',
  export: 'download',
  file: 'file',
  help: 'help',
  layout: 'align-left',
  page: 'layers',
  view: 'eye',
}

const menus = computed(() => {
  return MENU_GROUP_ORDER.map((group) => {
    return {
      icon: MENU_GROUP_ICONS[group],
      items: buildCommandMenuItems(commands.byGroup(group), execute),
      label: COMMAND_GROUP_LABELS[group],
    }
  })
})

function preventBrowserZoom(event: WheelEvent): void {
  if (event.ctrlKey || event.metaKey) {
    event.preventDefault()
  }
}

function execute(id: string, ...args: unknown[]): void {
  void commands.dispatch(id, ...args)
}

function fitToViewport(): void {
  execute('view.zoomFit')
}

useTheme(
  () => ctx.store().ui.themeMode,
  (error) => ctx.errors.capture(error, { source: 'theme.transition' }),
)
useCommandShortcuts(ctx)
useEventListener(window, 'wheel', preventBrowserZoom, {
  capture: true,
  passive: false,
})

onMounted(() => {
  if (window === window.top) {
    const stopUnloadGuard = guardDocumentUnload(
      window,
      () => ctx.store().document.dirty,
    )
    onScopeDispose(stopUnloadGuard)
  }

  // 首帧布局完成后适应窗口
  requestAnimationFrame(() => {
    fitToViewport()
  })
})
</script>

<template>
  <!-- 最小工作区：容器缩到阈值以下界面不再收缩，由外层容器接管滚动 -->
  <div
    data-designer-shell
    class="flex h-full flex-col overflow-hidden bg-app text-ink"
    :style="{
      minWidth: 'var(--designer-min-width)',
      minHeight: 'var(--designer-min-height)',
    }"
  >
    <menu-bar v-if="props.menuBar" data-tutorial="menu" :menus="menus" />
    <extension-slot name="designer.shell.before" />

    <div class="flex min-h-0 flex-1 flex-nowrap">
      <tool-bar v-if="props.toolBar" />
      <div class="flex min-w-0 flex-1 flex-col">
        <options-bar v-if="props.optionsBar" />
        <!-- 画布边界：渲染崩溃降级为提示块，不拖垮整个设计器 -->
        <error-boundary :runtime="errors">
          <canvas-stage data-tutorial="canvas" />
          <template #fallback="{ error, reset }">
            <fallback-block
              :detail="describeError(error)"
              class="min-h-0 flex-1"
              :title="trans('designer.designerShell.canvasRenderFailed')"
              @retry="reset"
            />
          </template>
        </error-boundary>
      </div>
      <panel-dock v-if="props.panels" />
    </div>

    <div
      class="flex h-7 shrink-0 items-center overflow-hidden border-t border-edge bg-panel px-3 text-compact text-ink-dim"
    >
      <status-hints />
    </div>
    <info-bar v-if="props.infoBar" @fit="fitToViewport" />
    <extension-slot name="designer.shell.after" />

    <context-menu />
    <toast-host />
    <preview-dialog />
    <dialog-session-host v-slot="{ session }" name="page">
      <page-dialog :session="session" />
    </dialog-session-host>
    <apply-template-dialog />
    <new-document-dialog />
    <data-source-dialog />
    <export-progress-dialog />
    <dialog-session-host v-slot="{ session }" name="repeat">
      <repeat-dialog :session="session" />
    </dialog-session-host>
    <dialog-session-host v-slot="{ session }" name="follow">
      <follow-dialog :session="session" />
    </dialog-session-host>
    <dialog-session-host v-slot="{ session }" name="follow-join">
      <follow-dialog :session="session" />
    </dialog-session-host>
    <dialog-session-host v-slot="{ session }" name="follow-manager">
      <follow-manager-dialog :session="session" />
    </dialog-session-host>
    <dialog-session-host v-slot="{ session }" name="repeat-manager">
      <repeat-manager-dialog :session="session" />
    </dialog-session-host>
    <dialog-session-host v-slot="{ session }" name="element">
      <element-dialog :session="session" />
    </dialog-session-host>
    <guide-dialog />
    <canvas-color-dialog />
    <template-library-dialog />
    <tutorial-dialog />
  </div>
</template>
