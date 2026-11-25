<script setup lang="ts">
import { useKeyboardShortcuts } from '@printstack/print-studio/ui'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import type {
  WindowAction,
  MenuAction as WorkspaceAction,
} from '../../shared/contracts'

import { trans } from '../locales/runtime'
import ClientIcon from '../ui/client-icon.vue'
import WindowTitlebar from '../ui/window-titlebar.vue'
import DesktopPanels from './desktop-panels.vue'
import { useInteraction } from './interaction'
import { useDesktopWorkspace } from './use-desktop-workspace'

type MenuAction =
  | 'about'
  | 'debug'
  | 'devtools'
  | 'overview'
  | 'quit'
  | 'update'
  | 'version'
  | WorkspaceAction
interface MenuItem {
  action: MenuAction
  developer?: boolean
  label: string
}
interface MenuGroup {
  icon: 'connection' | 'print' | 'tools'
  id: string
  items: MenuItem[]
  label: string
}

const menuGroups: MenuGroup[] = [
  {
    icon: 'print',
    id: 'print',
    items: [
      { action: 'jobs', label: 'client.jobs.jobs' },
      { action: 'printers', label: 'client.menu.printers' },
    ],
    label: 'client.menu.print',
  },
  {
    icon: 'connection',
    id: 'connection',
    items: [
      { action: 'connection', label: 'client.connection.title' },
      { action: 'configuration', label: 'client.configuration.title' },
    ],
    label: 'client.menu.connection',
  },
  {
    icon: 'tools',
    id: 'system',
    items: [
      { action: 'logs', label: 'client.logs.title' },
      { action: 'version', label: 'client.menu.version' },
      { action: 'update', label: 'client.menu.update' },
      { action: 'about', label: 'client.menu.about' },
      { action: 'devtools', developer: true, label: 'client.menu.devtools' },
      { action: 'quit', label: 'client.menu.quit' },
    ],
    label: 'client.menu.system',
  },
]
const sectionLabels: Record<string, string> = {
  configuration: 'client.configuration.title',
  connection: 'client.connection.title',
  history: 'client.jobs.jobs',
  jobs: 'client.jobs.jobs',
  logs: 'client.logs.title',
  overview: 'client.overview.navigation',
  printers: 'client.printers.title',
  queue: 'client.jobs.jobs',
}
const interaction = useInteraction()
const workspace = useDesktopWorkspace(window.desktop, interaction)
const {
  closeWindow,
  completePairingApproval,
  completePrinterSelection,
  dispatchMenuAction,
  error,
  info,
  pairingApproval,
  printerSelection,
  run,
  section,
  serviceStatus,
} = workspace
const expandedMenu = ref('print')
const maximized = ref(false)
const shell = ref({ developer: false, version: '' })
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
let offWindowState: (() => void) | undefined
let windowStateVersion = 0
const offCloseRequested = interaction.window.onCloseRequested(requestClose)

function isActiveItem(item: MenuItem): boolean {
  if (item.action === 'jobs') {
    return ['history', 'jobs', 'queue'].includes(section.value)
  }
  return item.action === section.value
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
function sectionGroupLabel(): string {
  const group = menuGroups.find((entry) => entry.items.some(isActiveItem))
  return trans(group?.label ?? 'client.overview.navigation')
}
async function runMenuAction(action: MenuAction): Promise<void> {
  if (action === 'quit' || action === 'devtools') {
    await interaction.window.action(action)
    return
  }
  if (action === 'debug') {
    await dispatchMenuAction('connection')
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

useKeyboardShortcuts(
  [
    {
      preventDefault: false,
      run: () => {
        contextMenu.value = null
      },
      shortcut: 'Escape',
    },
  ],
  { enabled: () => contextMenu.value !== null },
)

watch(section, () => {
  const group = menuGroups.find((entry) => entry.items.some(isActiveItem))
  if (group) {
    expandedMenu.value = group.id
  }
})
watch(pairingApproval, (request, _previous, onCleanup) => {
  if (!request) {
    return
  }
  const id = crypto.randomUUID()
  onCleanup(() => void run(() => interaction.dialog.dismiss(id)))
  void run(async () => {
    let approved = false
    try {
      const result = await interaction.dialog.open({
        id,
        kind: 'pairing',
        requestId: request.id,
        title: trans('client.approval.title'),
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
  const id = crypto.randomUUID()
  onCleanup(() => void run(() => interaction.dialog.dismiss(id)))
  void run(async () => {
    let selected: null | string = null
    try {
      const result = await interaction.dialog.open({
        id,
        kind: 'printer',
        requestId: request.id,
        title: trans('client.selection.title'),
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
  offWindowState?.()
  interaction.message.dispose()
})
</script>

<template>
  <main
    class="client"
    @contextmenu="openContextMenu"
    @pointerdown="handlePointerdown"
  >
    <WindowTitlebar
      :maximized="maximized"
      @close="run(() => interaction.window.action('close'))"
      @maximize="toggleMaximize"
      @minimize="run(() => interaction.window.action('minimize'))"
    >
      <div class="client__brand">
        <span class="client__brand-mark">P</span>
        <div class="client__brand-copy">
          <strong>Print Studio</strong>
          <span>{{ trans('client.menu.aboutDescription') }}</span>
        </div>
      </div>
    </WindowTitlebar>
    <div class="client__body">
      <nav
        :aria-label="trans('client.workspace.navigation')"
        class="client__nav"
      >
        <p class="client__nav-label">
          {{ trans('client.workspace.navigationGroup') }}
        </p>
        <button
          :aria-current="section === 'overview' ? 'page' : undefined"
          :class="[
            'client__nav-group-heading',
            { 'is-active': section === 'overview' },
          ]"
          @click="run(() => runMenuAction('overview'))"
        >
          <span class="client__nav-group-label">
            <ClientIcon name="home" />
            <span>{{ trans('client.overview.navigation') }}</span>
          </span>
        </button>
        <div
          v-for="group in menuGroups"
          :key="group.id"
          class="client__nav-group"
        >
          <button
            :aria-expanded="expandedMenu === group.id"
            :class="[
              'client__nav-group-heading',
              { 'is-expanded': expandedMenu === group.id },
            ]"
            @click="expandedMenu = expandedMenu === group.id ? '' : group.id"
          >
            <span class="client__nav-group-label">
              <ClientIcon :name="group.icon" />
              <span>{{ trans(group.label) }}</span>
            </span>
            <ClientIcon name="chevron" />
          </button>
          <div v-if="expandedMenu === group.id" class="client__nav-items">
            <template v-for="item in group.items" :key="item.action">
              <button
                v-if="!item.developer || shell.developer"
                :aria-current="isActiveItem(item) ? 'page' : undefined"
                :class="[
                  'client__nav-item',
                  { 'is-active': isActiveItem(item) },
                ]"
                @click="run(() => runMenuAction(item.action))"
              >
                {{ trans(item.label) }}
              </button>
            </template>
          </div>
        </div>
        <p class="client__nav-caption">Print Studio {{ shell.version }}</p>
      </nav>
      <section class="client__content">
        <div class="client__content-heading">
          <div>
            <span class="client__eyebrow">{{ sectionGroupLabel() }}</span>
            <h1>
              {{
                trans(sectionLabels[section] ?? 'client.overview.navigation')
              }}
            </h1>
          </div>
          <div class="client__header-actions">
            <button
              class="client__status client__status--button"
              @click="run(() => dispatchMenuAction('connection'))"
            >
              <i :class="`is-${serviceStatus}`"></i>
              {{ serviceLabel() }}
            </button>
          </div>
        </div>
        <div v-if="error" class="client__error" role="alert">{{ error }}</div>
        <div class="client__workspace">
          <section class="client__panel-scroll">
            <div
              :class="[
                'client__panel',
                { 'client__panel--printers': section === 'printers' },
              ]"
            >
              <DesktopPanels :workspace="workspace" />
            </div>
          </section>
        </div>
        <footer class="client__statusbar">
          <span>
            <i :class="`is-${serviceStatus}`"></i>
            {{ info?.url ?? serviceLabel() }}
          </span>
          <span>
            {{ trans('client.connection.count') }}
            {{ info?.connections ?? '—' }}
          </span>
        </footer>
      </section>
    </div>
    <div
      v-if="contextMenu"
      class="client__context-menu"
      role="menu"
      :style="{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }"
      @mousedown.prevent
    >
      <button
        v-for="item in contextItems"
        :key="item.action"
        :disabled="!item.enabled"
        role="menuitem"
        @click="contextAction(item.action)"
      >
        {{ trans(item.label) }}
      </button>
    </div>
  </main>
</template>
