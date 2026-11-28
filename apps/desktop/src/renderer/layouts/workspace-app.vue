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
import WorkspaceSidebar from './workspace/workspace-sidebar.vue'

const sectionLabels: Record<string, string> = {
  configuration: 'client.configuration.title',
  connection: 'client.connection.title',
  history: 'client.jobs.history',
  jobs: 'client.jobs.jobs',
  logs: 'client.logs.title',
  overview: 'client.overview.navigation',
  printers: 'client.menu.printers',
  queue: 'client.jobs.queue',
}

const serviceBadgeClasses = {
  loading: 'text-accent',
  running: 'text-client-success',
  unavailable: 'text-client-danger',
}

const pageVariants = {
  configuration: 'compact',
  connection: 'split',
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
const dialogRequest = dialog.request
const workspace = useDesktopWorkspace(window.desktop, interaction)
const { error, run, section, serviceStatus } = workspace
const workspaceHeading = ref<HTMLElement>()
const sidebar = ref<InstanceType<typeof WorkspaceSidebar>>()
const isMac = /Mac|iPhone|iPad/.test(navigator.platform)
const commandShortcut = isMac ? '⌘ K' : 'Ctrl K'

const { maximized, shell, windowAction } = useWorkspaceWindow({
  cancelDialogs: dialog.cancelAll,
  closeWindow: workspace.closeWindow,
  run,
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
  version: () => shell.value.version,
  window: interaction.window,
  workspace,
})
const {
  closePalette,
  commandPaletteOpen,
  executeCommand,
  openPalette,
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

function serviceLabel(): string {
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
      run: () => openPalette(),
      shortcut: isMac ? 'Meta+K' : 'Ctrl+K',
    },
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
  { enabled: () => !commandPaletteOpen.value && !dialogRequest.value },
)
</script>

<template>
  <main
    :inert="Boolean(dialogRequest)"
    class="flex h-full w-full flex-col overflow-hidden bg-app"
    @contextmenu="openContextMenu"
    @pointerdown="handlePointerdown"
  >
    <div :inert="commandPaletteOpen" class="flex min-h-0 flex-1">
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
            class="flex h-full min-w-0 items-center justify-between gap-4 pr-3 pl-6 max-[1100px]:pl-5"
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
            <t-button
              class="shrink-0 [-webkit-app-region:no-drag]"
              theme="default"
              variant="outline"
              @click.stop="openPalette()"
              @dblclick.stop
            >
              <template #icon>
                <client-icon class="size-4" name="search" />
              </template>
              <span>{{ trans('client.workspace.search') }}</span>
              <kbd
                class="ml-2 border-l border-edge pl-2 font-[inherit] text-xs text-ink-dim"
              >
                {{ commandShortcut }}
              </kbd>
            </t-button>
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
              class="workspace-service-status shrink-0"
              theme="default"
              variant="text"
              @click="
                executeCommand(
                  serviceStatus === 'running' ? 'overview' : 'configuration',
                )
              "
            >
              <span class="inline-flex items-center gap-2 whitespace-nowrap">
                <span
                  aria-hidden="true"
                  class="relative size-2 shrink-0 rounded-full bg-current motion-safe:after:absolute motion-safe:after:inset-0 motion-safe:after:rounded-[inherit] motion-safe:after:bg-current motion-safe:after:content-[''] motion-safe:after:animate-client-breathe"
                  :class="serviceBadgeClasses[serviceStatus]"
                ></span>
                <span class="workspace-service-status__label">
                  {{ serviceLabel() }}
                </span>
              </span>
            </t-button>
          </template>
        </window-titlebar>
        <div
          v-if="error"
          class="border-b border-client-danger-border bg-client-danger-bg px-7 py-[9px] text-danger"
          role="alert"
        >
          {{ error }}
        </div>
        <div
          class="relative flex min-h-0 min-w-0 flex-1 overflow-hidden bg-app"
        >
          <workspace-page-layout :variant="pageVariant(section)">
            <desktop-panels :workspace="workspace" :version="shell.version" />
          </workspace-page-layout>
        </div>
      </section>
    </div>
    <command-palette
      v-if="commandPaletteOpen"
      :developer="shell.developer"
      :recent="recentCommands"
      :shortcut="commandShortcut"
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
    @complete="dialog.complete"
  />
</template>
