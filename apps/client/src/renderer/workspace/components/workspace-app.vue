<script setup lang="ts">
import { useKeyboardShortcuts } from '@printstack/ui'
import { v7 as uuidv7 } from 'uuid'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import type {
  WindowAction,
  MenuAction as WorkspaceAction,
} from '@/shared/contracts'

import type { WorkspaceCommand, WorkspaceCommandId } from '../commands'
import type { WorkspaceSearchTarget } from '../search'

import DialogApp from '../../dialogs/dialog-app.vue'
import { trans } from '../../locales/runtime'
import { ClientTooltip } from '../../ui'
import ClientIcon from '../../ui/client-icon.vue'
import WindowTitlebar from '../../ui/window-titlebar.vue'
import { workspaceCommands } from '../commands'
import { useDesktopWorkspace } from '../composables/use-desktop-workspace'
import { useInteraction } from '../interaction'
import CommandPalette from './command-palette.vue'
import DesktopPanels from './desktop-panels.vue'
import WorkspacePageLayout from './workspace-page-layout.vue'

const sectionLabels: Record<string, string> = {
  configuration: 'client.configuration.title',
  connection: 'client.connection.title',
  history: 'client.jobs.jobs',
  jobs: 'client.jobs.jobs',
  logs: 'client.logs.title',
  overview: 'client.overview.navigation',
  printers: 'client.menu.printers',
  queue: 'client.jobs.jobs',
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
const dialogRequest = interaction.dialog.request
const workspace = useDesktopWorkspace(window.desktop, interaction)
const {
  closeWindow,
  completePairingApproval,
  completePrinterSelection,
  dispatchMenuAction,
  error,
  pairingApproval,
  printerSelection,
  run,
  section,
  serviceStatus,
} = workspace
const maximized = ref(false)
const shell = ref({ developer: false, version: '' })
const sidebarCollapsed = ref(false)
const sidebarToggleLabel = computed(() =>
  trans(
    sidebarCollapsed.value
      ? 'client.workspace.expandSidebar'
      : 'client.workspace.collapseSidebar',
  ),
)
const commandPaletteOpen = ref(false)
const paletteTrigger = ref<HTMLElement | null>(null)
const workspaceHeading = ref<HTMLElement>()
const sidebarToggle = ref<HTMLButtonElement | null>(null)
const navigation = workspaceCommands.filter((command) => command.navigation)
const mainNavigation = navigation.filter(
  (command) => command.group === 'workspace',
)
const settingsNavigation = navigation.filter(
  (command) => command.group === 'system',
)
const contextMenu = ref<null | {
  editable: boolean
  selection: boolean
  x: number
  y: number
}>(null)
const contextItems = computed(() => [
  {
    action: 'cut' as const,
    enabled: Boolean(
      contextMenu.value?.editable && contextMenu.value.selection,
    ),
    label: 'client.workspace.editCut',
  },
  {
    action: 'copy' as const,
    enabled: Boolean(contextMenu.value?.selection),
    label: 'client.workspace.editCopy',
  },
  {
    action: 'paste' as const,
    enabled: Boolean(contextMenu.value?.editable),
    label: 'client.workspace.editPaste',
  },
  {
    action: 'selectAll' as const,
    enabled: true,
    label: 'client.workspace.editSelectAll',
  },
])
const isMac = /Mac|iPhone|iPad/.test(navigator.platform)
const commandShortcut = isMac ? '⌘ K' : 'Ctrl K'
let offWindowState: (() => void) | undefined
let windowStateVersion = 0
const offCloseRequested = interaction.window.onCloseRequested(requestClose)
const offHidden = interaction.window.onHidden(interaction.dialog.cancelAll)

function isActiveItem(item: WorkspaceCommand): boolean {
  if (item.id === 'jobs') {
    return ['history', 'jobs', 'queue'].includes(section.value)
  }
  return item.id === section.value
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
async function runMenuAction(
  action:
    | 'about'
    | 'devtools'
    | 'overview'
    | 'quit'
    | 'update'
    | 'version'
    | WorkspaceAction,
): Promise<void> {
  if (action === 'quit' || action === 'devtools') {
    await interaction.window.action(action)
    return
  }
  if (action === 'version' || action === 'about' || action === 'update') {
    let message = `Print Studio ${shell.value.version}`
    let title = trans('client.menu.version')
    if (action === 'about') {
      message += `\n${trans('client.menu.aboutDescription')}`
      title = trans('client.menu.about')
    } else if (action === 'update') {
      message = trans('client.menu.updateMessage')
      title = trans('client.menu.update')
    }
    await interaction.dialog.alert({ message, title })
    return
  }
  await dispatchMenuAction(action)
}
function toggleMaximize(): void {
  void run(() => interaction.window.action('maximize'))
}
function openContextMenu(event: MouseEvent): void {
  if (!(event.target instanceof HTMLElement)) {
    return
  }
  const target = event.target
  const input =
    target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement
  const editable = input
    ? !target.readOnly && !target.disabled
    : target.isContentEditable
  const selection = input
    ? target.selectionStart !== target.selectionEnd
    : Boolean(window.getSelection()?.toString())
  if (!editable && !selection) {
    contextMenu.value = null
    return
  }
  event.preventDefault()
  contextMenu.value = {
    editable,
    selection,
    x: Math.min(event.clientX, window.innerWidth - 164),
    y: Math.min(event.clientY, window.innerHeight - 150),
  }
}
function contextAction(action: WindowAction): void {
  contextMenu.value = null
  void run(() => interaction.window.action(action))
}
function handlePointerdown(event: PointerEvent): void {
  if (
    event.target instanceof Element &&
    !event.target.closest('.client__context-menu')
  ) {
    contextMenu.value = null
  }
}
function requestClose(): void {
  void run(closeWindow)
}

function openPalette(): void {
  if (commandPaletteOpen.value) {
    return
  }
  paletteTrigger.value =
    document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null
  commandPaletteOpen.value = true
  void run(workspace.refreshLogs)
}

async function selectSearchResult(
  target: WorkspaceSearchTarget,
): Promise<void> {
  closePalette()
  const action = {
    job: 'jobs',
    log: 'logs',
    printer: 'printers',
    trust: 'connection',
  } as const
  await run(() => dispatchMenuAction(action[target.kind]))
  if (target.kind === 'job') {
    workspace.requestedJobId.value = target.value
    return
  }
  if (
    target.kind === 'printer' &&
    workspace.printers.value.some((printer) => printer.name === target.value)
  ) {
    workspace.selectedPrinter.value = target.value
  }
  await nextTick()
  const element = Array.from(
    document.querySelectorAll<HTMLElement>('[data-search-kind]'),
  ).find((entry) => {
    return (
      entry.dataset.searchKind === target.kind &&
      entry.dataset.searchValue === target.value
    )
  })
  element?.scrollIntoView({ block: 'center' })
  element?.focus({ preventScroll: true })
}
function closePalette(): void {
  if (!commandPaletteOpen.value) {
    return
  }
  commandPaletteOpen.value = false
  paletteTrigger.value?.focus()
  paletteTrigger.value = null
}
function toggleSidebar(): void {
  sidebarCollapsed.value = !sidebarCollapsed.value
  void nextTick(() => sidebarToggle.value?.focus())
}

async function executeCommand(commandId: WorkspaceCommandId): Promise<void> {
  const command = workspaceCommands.find((entry) => entry.id === commandId)
  if (!command || (command.developer && !shell.value.developer)) {
    return
  }
  closePalette()
  if (commandId === 'toggle-sidebar') {
    toggleSidebar()
    return
  }
  if (commandId === 'theme-light') {
    await run(() => workspace.setTheme('light'))
    return
  }
  if (commandId === 'theme-dark') {
    await run(() => workspace.setTheme('dark'))
    return
  }
  if (commandId === 'theme-system') {
    await run(() => workspace.setTheme('system'))
    return
  }
  if (commandId === 'refresh-printers') {
    await run(() => workspace.refreshPrinters(true))
    return
  }
  await run(() => runMenuAction(commandId))
}

useKeyboardShortcuts(
  [
    {
      run: openPalette,
      shortcut: isMac ? 'Meta+K' : 'Ctrl+K',
    },
    {
      run: toggleSidebar,
      shortcut: isMac ? 'Meta+B' : 'Ctrl+B',
    },
    {
      preventDefault: false,
      run: () => {
        contextMenu.value = null
        if (commandPaletteOpen.value) {
          closePalette()
        }
      },
      shortcut: 'Escape',
    },
  ],
  { enabled: () => !commandPaletteOpen.value && !dialogRequest.value },
)

let dialogTrigger: HTMLElement | undefined
watch(dialogRequest, (request, previous) => {
  if (request && !previous) {
    const focused = document.activeElement
    dialogTrigger =
      paletteTrigger.value ??
      (focused instanceof HTMLElement ? focused : undefined)
    contextMenu.value = null
    commandPaletteOpen.value = false
    paletteTrigger.value = null
  } else if (!request) {
    const trigger = dialogTrigger
    dialogTrigger = undefined
    void nextTick(() => {
      if (dialogRequest.value) {
        return
      }
      trigger?.focus({ preventScroll: true })
      if (document.activeElement !== trigger || trigger === document.body) {
        workspaceHeading.value?.focus({ preventScroll: true })
      }
    })
  }
})

watch(pairingApproval, (request, _previous, onCleanup) => {
  if (!request) {
    return
  }
  const id = uuidv7()
  onCleanup(() => interaction.dialog.dismiss(id))
  void run(async () => {
    let approved = false
    try {
      const result = await interaction.dialog.open({
        id,
        kind: 'pairing',
        request,
      })
      approved = result === true
    } finally {
      if (pairingApproval.value?.id === request.id) {
        await completePairingApproval(approved)
      }
    }
  })
})
watch(printerSelection, (request, _previous, onCleanup) => {
  if (!request) {
    return
  }
  const id = uuidv7()
  onCleanup(() => interaction.dialog.dismiss(id))
  void run(async () => {
    let selected: null | string = null
    try {
      const result = await interaction.dialog.open({
        id,
        kind: 'printer',
        request,
      })
      selected = typeof result === 'string' ? result : null
    } finally {
      if (printerSelection.value?.id === request.id) {
        await completePrinterSelection(selected)
      }
    }
  })
})
onMounted(() => {
  offWindowState = interaction.window.onState((state) => {
    windowStateVersion++
    maximized.value = state
  })
  void run(async () => {
    const version = windowStateVersion
    const state = await interaction.window.getShellState()
    if (version === windowStateVersion) {
      maximized.value = state.maximized
    }
    shell.value = { developer: state.developer, version: state.version }
  })
})
onBeforeUnmount(() => {
  offCloseRequested()
  offHidden()
  offWindowState?.()
  interaction.dialog.cancelAll()
  interaction.message.dispose()
})
</script>

<template>
  <main
    :inert="Boolean(dialogRequest)"
    class="flex h-full w-full flex-col overflow-hidden bg-app"
    @contextmenu="openContextMenu"
    @pointerdown="handlePointerdown"
  >
    <div class="flex min-h-0 flex-1">
      <nav
        :aria-label="trans('client.workspace.navigation')"
        class="flex flex-none flex-col overflow-auto border-r border-edge bg-panel px-2 pt-2 pb-2.5"
        :class="sidebarCollapsed ? 'w-desktop-rail' : 'w-desktop-sidebar'"
      >
        <div
          class="-mx-2 -mt-2 mb-3 flex h-desktop-header min-w-0 items-center gap-2.5 px-3 [-webkit-app-region:drag]"
        >
          <span
            class="grid size-7 flex-none place-items-center rounded-desktop bg-accent text-on-accent"
          >
            <client-icon class="size-4" name="print" />
          </span>
          <div v-if="!sidebarCollapsed" class="grid leading-[1.25]">
            <strong class="text-[14px] font-[650]">Print Studio</strong>
            <span class="mt-0.5 text-xs text-ink-muted">
              {{ trans('client.menu.aboutDescription') }}
            </span>
          </div>
        </div>
        <p
          v-if="!sidebarCollapsed"
          class="mx-2.5 mt-0 mb-[9px] text-xs font-semibold text-ink-muted"
        >
          {{ trans('client.workspace.navigationGroup') }}
        </p>
        <client-tooltip
          v-for="item in mainNavigation"
          :key="item.id"
          :content="trans(item.label)"
          :disabled="!sidebarCollapsed"
          placement="right"
        >
          <button
            :aria-current="isActiveItem(item) ? 'page' : undefined"
            :aria-label="trans(item.label)"
            class="flex min-h-9 w-full min-w-0 items-center gap-2.5 overflow-hidden rounded-client-control border-0 bg-transparent text-left text-ellipsis whitespace-nowrap text-ink-dim hover:bg-panel-3 hover:text-accent aria-[current=page]:bg-accent-soft aria-[current=page]:font-semibold aria-[current=page]:text-accent"
            :class="sidebarCollapsed ? 'justify-center px-0' : 'px-2.5'"
            type="button"
            @click="executeCommand(item.id)"
          >
            <client-icon class="size-4 flex-none" :name="item.icon" />
            <span v-if="!sidebarCollapsed">{{ trans(item.label) }}</span>
          </button>
        </client-tooltip>
        <div class="flex-1"></div>
        <client-tooltip
          v-for="item in settingsNavigation"
          :key="item.id"
          :content="trans(item.label)"
          :disabled="!sidebarCollapsed"
          placement="right"
        >
          <button
            :aria-current="isActiveItem(item) ? 'page' : undefined"
            :aria-label="trans(item.label)"
            class="flex min-h-9 w-full min-w-0 items-center gap-2.5 overflow-hidden rounded-client-control border-0 bg-transparent text-left text-ellipsis whitespace-nowrap text-ink-dim hover:bg-panel-3 hover:text-accent aria-[current=page]:bg-accent-soft aria-[current=page]:font-semibold aria-[current=page]:text-accent"
            :class="sidebarCollapsed ? 'justify-center px-0' : 'px-2.5'"
            type="button"
            @click="executeCommand(item.id)"
          >
            <client-icon class="size-4 flex-none" :name="item.icon" />
            <span v-if="!sidebarCollapsed">{{ trans(item.label) }}</span>
          </button>
        </client-tooltip>
        <client-tooltip
          :content="sidebarToggleLabel"
          :disabled="!sidebarCollapsed"
          placement="right"
        >
          <button
            ref="sidebarToggle"
            :aria-label="sidebarToggleLabel"
            class="flex min-h-9 w-full min-w-0 items-center gap-2.5 overflow-hidden rounded-client-control border-0 bg-transparent text-left text-ellipsis whitespace-nowrap text-ink-dim hover:bg-panel-3 hover:text-accent"
            :class="sidebarCollapsed ? 'justify-center px-0' : 'px-2.5'"
            type="button"
            @click="toggleSidebar"
          >
            <client-icon class="size-4 flex-none" name="panel" />
            <span v-if="!sidebarCollapsed">
              {{ trans('client.workspace.collapseSidebar') }}
            </span>
          </button>
        </client-tooltip>
        <p
          v-if="!sidebarCollapsed"
          class="mx-2.5 mt-4 mb-0 text-xs text-ink-muted"
        >
          Print Studio {{ shell.version }}
        </p>
      </nav>
      <section class="flex min-h-0 min-w-0 flex-1 flex-col">
        <window-titlebar
          :maximized="maximized"
          :mac="isMac"
          @close="run(() => interaction.window.action('close'))"
          @maximize="toggleMaximize"
          @minimize="run(() => interaction.window.action('minimize'))"
        >
          <div class="flex h-full items-center justify-between gap-4 pr-4 pl-6">
            <h1
              ref="workspaceHeading"
              class="m-0 truncate text-[14px] leading-[1.35] font-[650]"
              tabindex="-1"
            >
              {{
                trans(sectionLabels[section] ?? 'client.overview.navigation')
              }}
            </h1>
            <button
              class="flex min-h-8 min-w-[180px] items-center gap-2 rounded-desktop border border-edge bg-panel-2 px-2 text-left text-ink-muted hover:bg-panel-3 [-webkit-app-region:no-drag]"
              type="button"
              @click.stop="openPalette"
              @dblclick.stop
            >
              <client-icon class="size-4" name="search" />
              <span>{{ trans('client.workspace.search') }}</span>
              <kbd
                class="ml-auto rounded-sm bg-panel-3 px-1.25 py-0.5 font-[inherit] text-xs text-ink-muted"
              >
                {{ commandShortcut }}
              </kbd>
            </button>
          </div>
          <template #actions>
            <button
              v-if="section === 'configuration' && shell.developer"
              class="flex min-h-8 items-center gap-1.5 rounded-client-control border-0 bg-transparent px-[11px] text-xs text-ink-dim hover:bg-panel-3 hover:text-accent"
              type="button"
              @dblclick.stop
              @click="executeCommand('devtools')"
            >
              <client-icon class="size-3.5" name="tools" />
              {{ trans('client.menu.devtools') }}
            </button>
            <button
              class="flex min-h-8 items-center gap-[7px] rounded-client-control border-0 bg-transparent px-[11px] text-xs text-ink-dim hover:bg-panel-3 hover:text-accent"
              type="button"
              @dblclick.stop
              @click="
                run(() =>
                  dispatchMenuAction(
                    serviceStatus === 'running' ? 'overview' : 'configuration',
                  ),
                )
              "
            >
              <i
                class="size-[7px] flex-none rounded-full"
                :class="{
                  'bg-success': serviceStatus === 'running',
                  'bg-ink-muted': serviceStatus === 'loading',
                  'bg-danger': serviceStatus === 'unavailable',
                }"
              ></i>
              {{ serviceLabel() }}
            </button>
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
          class="relative flex min-h-0 min-w-0 flex-1 overflow-hidden bg-panel"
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
    @complete="interaction.dialog.complete"
  />
</template>
