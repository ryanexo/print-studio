<script setup lang="ts">
import { ref } from 'vue'

import ClientIcon from '../components/client-icon.vue'
import WindowTitlebar from '../components/window-titlebar.vue'
import { useDesktopWorkspace } from '../composables/use-desktop-workspace'
import { useKeyboardShortcuts } from '../composables/use-keyboard-shortcuts'
import { useWorkspaceCommandPalette } from '../composables/workspace/use-workspace-command-palette'
import { useWorkspaceContextMenu } from '../composables/workspace/use-workspace-context-menu'
import { useWorkspaceDialogs } from '../composables/workspace/use-workspace-dialogs'
import { useWorkspaceWindow } from '../composables/workspace/use-workspace-window'
import { createWorkspaceShellCommands } from '../composables/workspace/workspace-shell-commands'
import DialogApp from '../dialogs/dialog-app.vue'
import { trans } from '../locales/runtime'
import { useInteraction } from '../services/interaction'
import DesktopPanels from './desktop-panels.vue'
import WorkspacePageLayout from './workspace-page-layout.vue'
import CommandPalette from './workspace/command-palette.vue'
import WorkspaceBackground from './workspace/workspace-background.vue'
import WorkspaceSidebar from './workspace/workspace-sidebar.vue'

const sectionLabels: Record<string, string> = {
  configuration: 'client.configuration.title',
  connection: 'client.connection.title',
  history: 'client.jobs.history',
  logs: 'client.logs.title',
  overview: 'client.overview.navigation',
  printers: 'client.menu.printers',
  queue: 'client.jobs.queue',
}

const serviceBadgeClasses = {
  loading: 'text-accent',
  running: 'text-success',
  unavailable: 'text-danger',
}

const pageVariants = {
  configuration: 'compact',
  connection: 'compact',
  printers: 'split',
} as const

/** 选择当前工作区页面的内容布局。 */
function pageVariant(section: string): 'compact' | 'split' | undefined {
  if (
    section === 'configuration' ||
    section === 'connection' ||
    section === 'printers'
  ) {
    return pageVariants[section]
  }
}
const interaction = useInteraction()
const { dialog, message } = interaction
const { presented: dialogPresented, request: dialogRequest } = dialog
const workspace = useDesktopWorkspace(window.desktop, interaction)
const { error, run, section, serviceIssue, serviceStatus, updateState } =
  workspace
const workspaceHeading = ref<HTMLElement>()
const sidebar = ref<InstanceType<typeof WorkspaceSidebar>>()
const isMac = /Mac|iPhone|iPad/.test(navigator.platform)

const { maximized, shell, windowAction } = useWorkspaceWindow({
  cancelDialogs: dialog.cancelAll,
  dialog,
  run,
  saveGeneralSettings: workspace.saveGeneralSettings,
  window: interaction.window,
})
const {
  closeContextMenu,
  contextAction,
  contextItems,
  contextMenu,
  handlePointerdown,
  openContextMenu,
} = useWorkspaceContextMenu(windowAction)
const invokeCommand = createWorkspaceShellCommands({
  dialog,
  toggleSidebar,
  update: workspace.openUpdate,
  version: () => shell.value.version,
  window: interaction.window,
  workspace,
})
const {
  closePalette,
  commandPaletteOpen,
  executeCommand,
  recentCommands,
  selectSearchResult,
  yieldFocusToDialog,
} = useWorkspaceCommandPalette({
  dialogRequest,
  invokeCommand,
  isDeveloper: () => shell.value.developer,
  workspace,
})

useWorkspaceDialogs({
  completePairingApproval: workspace.completePairingApproval,
  completePrinterSelection: workspace.completePrinterSelection,
  dialog,
  heading: workspaceHeading,
  message,
  onOpen: () => {
    closeContextMenu()
    return yieldFocusToDialog()
  },
  pairingApproval: workspace.pairingApproval,
  printerSelection: workspace.printerSelection,
  run,
})

/** 将快捷键与命令指向侧栏自身的折叠行为。 */
function toggleSidebar(): void {
  sidebar.value?.toggleSidebar()
}

/** 报告弹层失败；队列已按取消结算，用户可以重试。 */
function reportDialogFailure(cause: unknown): void {
  console.error('Workspace dialog failed', cause)
  message.setError(trans('client.workspace.dialogFailed'))
}

/** 显示连接服务状态及已知的端口冲突。 */
function serviceLabel(): string {
  if (serviceIssue.value === 'address-in-use') {
    return trans('client.workspace.serviceAddressInUse')
  }
  if (serviceStatus.value === 'running') {
    return trans('client.workspace.serviceRunning')
  }
  if (serviceStatus.value === 'unavailable') {
    return trans('client.workspace.serviceUnavailable')
  }
  return trans('client.workspace.statusLoading')
}
useKeyboardShortcuts(
  [
    {
      run: toggleSidebar,
      shortcut: isMac ? 'Meta+B' : 'Ctrl+B',
    },
    {
      preventDefault: false,
      run: () => {
        closeContextMenu()
        if (commandPaletteOpen.value) {
          closePalette()
        }
      },
      shortcut: 'Escape',
    },
  ],
  { enabled: () => !commandPaletteOpen.value && !dialogPresented.value },
)
</script>

<template>
  <main
    :inert="dialogPresented"
    class="relative isolate flex h-full w-full flex-col overflow-hidden bg-app"
    @contextmenu="openContextMenu"
    @pointerdown="handlePointerdown"
  >
    <workspace-background :blocked="dialogPresented || commandPaletteOpen">
      <workspace-sidebar
        ref="sidebar"
        :section="section"
        :version="shell.version"
        :workspace="workspace"
        @execute="executeCommand"
      />
      <section class="flex min-h-0 min-w-0 flex-1 flex-col">
        <window-titlebar
          :maximized="maximized"
          :mac="isMac"
          @close="windowAction('close')"
          @maximize="windowAction('maximize')"
          @minimize="windowAction('minimize')"
        >
          <div
            class="flex h-full min-w-0 items-center pr-3 pl-6 max-[1100px]:pl-5"
          >
            <h1
              ref="workspaceHeading"
              class="m-0 truncate text-[14px] leading-[1.35] font-[650]"
              tabindex="-1"
            >
              {{
                sectionLabels[section]
                  ? trans(sectionLabels[section])
                  : trans('client.overview.navigation')
              }}
            </h1>
          </div>
          <template #actions>
            <t-button
              v-if="section === 'configuration' && shell.developer"
              theme="primary"
              variant="text"
              @click="executeCommand('devtools')"
            >
              <template #icon>
                <client-icon class="size-4" name="tools" />
              </template>
              {{ trans('client.menu.devtools') }}
            </t-button>
            <t-button
              v-if="updateState?.phase === 'ready' && updateState.canInstall"
              class="mx-client-gutter-s shrink-0 rounded-client-control-sm! bg-accent-subtle! px-client-gutter-s! text-brand-ink! transition-colors! hover:bg-accent-soft! focus-visible:bg-accent-soft! active:bg-accent-soft! motion-safe:animate-client-reveal motion-reduce:transition-none!"
              :class="{
                '[animation-play-state:paused]!':
                  dialogPresented || commandPaletteOpen,
              }"
              size="small"
              theme="primary"
              variant="outline"
              @click="executeCommand('update')"
            >
              <template #icon>
                <client-icon class="size-3.5 shrink-0" name="update" />
              </template>
              {{ trans('client.update.pending') }}
            </t-button>
            <t-button
              class="workspace-service-status shrink-0"
              theme="default"
              variant="text"
              @click="
                executeCommand(
                  serviceStatus === 'running'
                    ? 'overview'
                    : 'connection-settings',
                )
              "
            >
              <span class="inline-flex items-center gap-2 whitespace-nowrap">
                <span
                  aria-hidden="true"
                  class="relative size-2 shrink-0 rounded-full bg-current motion-safe:after:absolute motion-safe:after:inset-0 motion-safe:after:rounded-[inherit] motion-safe:after:bg-current motion-safe:after:content-[''] motion-safe:after:animate-client-breathe"
                  :class="serviceBadgeClasses[serviceStatus]"
                ></span>
                <span
                  aria-live="polite"
                  class="workspace-service-status__label"
                >
                  {{ serviceLabel() }}
                </span>
              </span>
            </t-button>
          </template>
        </window-titlebar>
        <div
          v-if="error"
          class="border-b border-danger-border bg-danger-surface px-7 py-[9px] text-danger"
          role="alert"
        >
          {{ error }}
        </div>
        <div
          class="relative flex min-h-0 min-w-0 flex-1 overflow-hidden bg-app"
        >
          <workspace-page-layout :variant="pageVariant(section)">
            <desktop-panels
              :update="() => executeCommand('update')"
              :workspace="workspace"
              :version="shell.version"
            />
          </workspace-page-layout>
        </div>
      </section>
    </workspace-background>
    <command-palette
      v-if="commandPaletteOpen"
      :developer="shell.developer"
      :recent="recentCommands"
      :workspace="workspace"
      @close="closePalette"
      @execute="executeCommand"
      @select="selectSearchResult"
    />
    <div
      v-if="contextMenu"
      class="client__context-menu fixed z-[10001] grid w-[152px] rounded-[var(--studio-menu-radius)] border border-edge bg-menu-surface p-1 shadow-[0_6px_16px_var(--color-shadow)]"
      role="menu"
      :style="{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }"
      @mousedown.prevent
    >
      <button
        v-for="item in contextItems"
        :key="item.action"
        :disabled="!item.enabled"
        class="min-h-7.5 rounded-client-control border-0 bg-transparent px-2.5 text-left text-menu-foreground enabled:hover:bg-menu-hover disabled:cursor-not-allowed disabled:text-ink-disabled"
        role="menuitem"
        @click="contextAction(item.action)"
      >
        {{ trans(item.label) }}
      </button>
    </div>
  </main>
  <dialog-app
    v-if="dialogRequest"
    :key="dialogRequest.id"
    :request="dialogRequest"
    :workspace="workspace"
    @complete="dialog.complete"
    @failed="reportDialogFailure"
    @presented="dialog.present"
  />
</template>
