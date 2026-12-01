<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'

import type { useDesktopWorkspace } from '../../composables/use-desktop-workspace'
import type { WorkspaceRoute } from '../../router'
import type {
  WorkspaceCommand,
  WorkspaceCommandId,
} from '../../services/commands'

import logoUrl from '../../../../assets/icon.png?inline'
import { ClientTooltip } from '../../components'
import ClientIcon from '../../components/client-icon.vue'
import { trans } from '../../locales/runtime'
import { workspaceCommands } from '../../services/commands'
import { jobCategory, printerState } from '../../services/job-console'
import WorkspaceSidebarMenu from './workspace-sidebar-menu.vue'

const props = defineProps<{
  section: WorkspaceRoute
  version: string
  workspace: Pick<
    ReturnType<typeof useDesktopWorkspace>,
    'jobs' | 'jobsStatus' | 'pairingApproval' | 'printers' | 'printersStatus'
  >
}>()
const emit = defineEmits<{ execute: [command: WorkspaceCommandId] }>()

const sidebarStorageKey = 'print-studio.workspace.sidebar-collapsed'
const sidebarCollapsed = ref(localStorage.getItem(sidebarStorageKey) === 'true')
watch(sidebarCollapsed, (collapsed) => {
  localStorage.setItem(sidebarStorageKey, String(collapsed))
})
const sidebarToggleLabel = computed(() =>
  sidebarCollapsed.value
    ? trans('client.workspace.expandSidebar')
    : trans('client.workspace.collapseSidebar'),
)
const sidebarToggle = ref<{ $el: HTMLButtonElement }>()
const navigationGroups = (['workspace', 'system'] as const).map((group) => {
  return {
    commands: workspaceCommands.filter(
      (command) => command.navigation === true && command.group === group,
    ),
    group,
    label:
      group === 'workspace'
        ? 'client.workspace.navigationGroup'
        : 'client.menu.system',
  }
})
/** 复用命令注册表中的任务子页面及其本地化名称。 */
const jobNavigation = computed(() =>
  workspaceCommands
    .filter((command) => command.navigation === 'jobs')
    .map((command) => {
      return { id: command.id, label: trans(command.label) }
    }),
)
const jobIssueCount = computed(() =>
  props.workspace.jobsStatus.value === 'ready'
    ? props.workspace.jobs.value.filter((job) => jobCategory(job) === 'issues')
        .length
    : 0,
)
const printerIssueCount = computed(() =>
  props.workspace.printersStatus.value === 'ready'
    ? props.workspace.printers.value.filter(
        (printer) => printerState(printer, true) !== 'available',
      ).length
    : 0,
)
const sidebarStatus = computed<Partial<Record<WorkspaceCommandId, string>>>(
  () => {
    let printerStatus: string | undefined
    if (printerIssueCount.value) {
      printerStatus = trans('client.workspace.sidebarPrinterIssues', {
        count: String(printerIssueCount.value),
      })
    } else if (
      props.workspace.printersStatus.value === 'ready' &&
      !props.workspace.printers.value.length
    ) {
      printerStatus = trans('client.workspace.sidebarNoPrinters')
    }
    return {
      connection: props.workspace.pairingApproval.value
        ? trans('client.connection.pending')
        : undefined,
      printers: printerStatus,
    }
  },
)
/** 保持任务子页面与侧栏父项的选中态联动。 */
function isActiveItem(item: WorkspaceCommand): boolean {
  if (item.id === 'jobs') {
    return ['history', 'queue'].includes(props.section)
  }
  return item.id === props.section
}
/** 切换侧栏宽度并将焦点移回切换按钮。 */
function toggleSidebar(): void {
  sidebarCollapsed.value = !sidebarCollapsed.value
  void nextTick(() => sidebarToggle.value?.$el.focus())
}

defineExpose({ toggleSidebar })
</script>

<template>
  <nav
    :aria-label="trans('client.workspace.navigation')"
    class="client-sidebar flex flex-none flex-col overflow-auto border-r border-edge px-2 pt-2 pb-2.5"
    :class="sidebarCollapsed ? 'w-desktop-rail' : 'w-desktop-sidebar'"
  >
    <div
      class="-mx-2 -mt-2 mb-3 flex h-desktop-header min-w-0 items-center gap-2.5 px-3 [-webkit-app-region:drag]"
    >
      <img :src="logoUrl" alt="" class="size-7 flex-none rounded-desktop" />
      <div v-if="!sidebarCollapsed" class="grid leading-[1.25]">
        <strong class="text-[14px] font-[650]">Print Studio</strong>
        <span class="mt-0.5 text-xs text-ink-dim">
          {{ trans('client.menu.aboutDescription') }}
        </span>
      </div>
    </div>
    <template v-for="group in navigationGroups" :key="group.group">
      <div v-if="group.group === 'system'" class="flex-1"></div>
      <div
        class="grid gap-0.5"
        :class="
          group.group === 'system' ? 'mt-3 border-t border-edge pt-2' : ''
        "
        role="group"
        :aria-label="trans(group.label)"
      >
        <p
          v-if="!sidebarCollapsed"
          class="mx-2.5 mt-0 mb-1.5 text-xs font-semibold text-ink-dim"
        >
          {{ trans(group.label) }}
        </p>
        <div v-for="item in group.commands" :key="item.id">
          <div class="relative">
            <workspace-sidebar-menu
              v-slot="{ activate, expanded, menuId }"
              :active="section"
              :disabled="item.id !== 'jobs' || !sidebarCollapsed"
              :items="jobNavigation"
              :label="trans('client.jobs.jobs')"
              @select="emit('execute', $event)"
            >
              <client-tooltip
                :content="
                  [trans(item.label), sidebarStatus[item.id]]
                    .filter(Boolean)
                    .join(' · ')
                "
                :disabled="
                  !sidebarCollapsed || (item.id === 'jobs' && expanded)
                "
                placement="right"
              >
                <t-button
                  :aria-current="item.id === section ? 'page' : undefined"
                  :aria-label="trans(item.label)"
                  :aria-description="sidebarStatus[item.id]"
                  :aria-haspopup="
                    item.id === 'jobs' && sidebarCollapsed ? 'menu' : undefined
                  "
                  :aria-expanded="
                    item.id === 'jobs' && sidebarCollapsed
                      ? expanded
                      : undefined
                  "
                  :aria-controls="
                    item.id === 'jobs' && sidebarCollapsed ? menuId : undefined
                  "
                  :data-active="isActiveItem(item) || undefined"
                  class="client-navigation-button"
                  :class="{
                    'client-navigation-button--inset':
                      item.id === 'jobs' && jobIssueCount,
                  }"
                  theme="primary"
                  variant="text"
                  @click="activate($event, () => emit('execute', item.id))"
                >
                  <template #icon>
                    <client-icon class="size-4 flex-none" :name="item.icon" />
                  </template>
                  <span
                    v-if="!sidebarCollapsed"
                    class="min-w-0 flex-1 truncate"
                  >
                    {{ trans(item.label) }}
                  </span>
                  <t-badge
                    v-if="sidebarStatus[item.id]"
                    aria-hidden="true"
                    color="var(--color-warning)"
                    class="ml-auto"
                    :class="sidebarCollapsed ? 'absolute top-0 right-0' : ''"
                    :count="
                      item.id === 'printers' && printerIssueCount
                        ? printerIssueCount
                        : '!'
                    "
                    :max-count="99"
                  />
                </t-button>
              </client-tooltip>
            </workspace-sidebar-menu>
            <div
              v-if="item.id === 'jobs' && jobIssueCount"
              class="absolute right-0"
              :class="sidebarCollapsed ? 'top-0' : 'top-1/2 -translate-y-1/2'"
            >
              <client-tooltip
                :content="
                  trans('client.workspace.sidebarIssues', {
                    count: String(jobIssueCount),
                  })
                "
                :disabled="!sidebarCollapsed"
                placement="right"
              >
                <t-button
                  :aria-label="
                    trans('client.workspace.sidebarIssues', {
                      count: String(jobIssueCount),
                    })
                  "
                  class="client-navigation-badge"
                  :class="{
                    'client-navigation-badge--collapsed': sidebarCollapsed,
                  }"
                  theme="warning"
                  variant="text"
                  @click="emit('execute', 'job-issues')"
                >
                  <t-badge
                    v-if="sidebarCollapsed"
                    aria-hidden="true"
                    color="var(--color-warning)"
                    :count="jobIssueCount"
                    :max-count="99"
                  />
                  <template v-else>
                    {{ jobIssueCount > 99 ? '99+' : jobIssueCount }}
                  </template>
                </t-button>
              </client-tooltip>
            </div>
          </div>
          <div
            v-if="item.id === 'jobs' && isActiveItem(item) && !sidebarCollapsed"
            class="my-1 ml-5 grid gap-0.5 pl-2"
          >
            <t-button
              v-for="child in jobNavigation"
              :key="child.id"
              :aria-current="section === child.id ? 'page' : undefined"
              :data-active="section === child.id || undefined"
              class="client-navigation-button"
              theme="primary"
              variant="text"
              @click="emit('execute', child.id)"
            >
              {{ child.label }}
            </t-button>
          </div>
        </div>
      </div>
    </template>
    <client-tooltip
      :content="sidebarToggleLabel"
      :disabled="!sidebarCollapsed"
      placement="right"
    >
      <t-button
        ref="sidebarToggle"
        :aria-label="sidebarToggleLabel"
        :aria-expanded="!sidebarCollapsed"
        class="client-navigation-button"
        theme="primary"
        variant="text"
        @click="toggleSidebar"
      >
        <template #icon>
          <client-icon class="size-4 flex-none" name="panel" />
        </template>
        <span v-if="!sidebarCollapsed">{{ sidebarToggleLabel }}</span>
      </t-button>
    </client-tooltip>
    <p v-if="!sidebarCollapsed" class="mx-2.5 mt-4 mb-0 text-xs text-ink-dim">
      Print Studio {{ version }}
    </p>
  </nav>
</template>
