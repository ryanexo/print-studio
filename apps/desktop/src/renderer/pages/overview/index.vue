<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'

import type { DesktopJob } from '@/shared/contracts'

import ClientEmptyValue from '@/renderer/components/client-empty-value.vue'
import ClientHeading from '@/renderer/components/client-heading.vue'
import ClientIcon from '@/renderer/components/client-icon.vue'
import { trans } from '@/renderer/locales/runtime'

import type { useDesktopWorkspace } from '../../composables/use-desktop-workspace'

import { useInteraction } from '../../services/interaction'
import {
  executionSeconds,
  isRunning,
  jobCategory,
  printerState,
} from '../../services/job-console'
import OverviewCard from './overview-card.vue'
import OverviewLink from './overview-link.vue'
import OverviewStat from './overview-stat.vue'
import QuickPrintControls from './quick-print-controls.vue'
import RecentJobsTable from './recent-jobs-table.vue'

/** 将设备、连接和任务状态分组；异常的恢复操作留在对应卡片脚注。 */
const props = defineProps<{
  workspace: InstanceType<typeof QuickPrintControls>['$props']['workspace'] &
    Pick<
      ReturnType<typeof useDesktopWorkspace>,
      | 'dispatchMenuAction'
      | 'info'
      | 'jobs'
      | 'jobsStatus'
      | 'jobsUpdatedAt'
      | 'pairingApproval'
      | 'printers'
      | 'printersStatus'
      | 'reconnectService'
      | 'refreshJobs'
      | 'refreshPrinters'
      | 'requestedJobId'
      | 'run'
      | 'serviceStatus'
    >
}>()
const {
  dispatchMenuAction,
  info,
  jobs,
  jobsStatus,
  jobsUpdatedAt,
  pairingApproval,
  printers,
  printersStatus,
  reconnectService,
  refreshJobs,
  refreshPrinters,
  requestedJobId,
  run,
  serviceStatus,
} = props.workspace
const quickPrint = ref<InstanceType<typeof QuickPrintControls>>()
const quickPrintAction = ref<InstanceType<typeof OverviewLink>>()
const refreshingDevices = ref(false)
const refreshingJobs = ref(false)
const jobCounts = computed(() => {
  const counts = { active: 0, done: 0, issues: 0 }
  for (const job of jobs.value) {
    counts[jobCategory(job)]++
  }
  return counts
})
const recentJobs = computed(() =>
  [...jobs.value]
    .sort((a, b) => b.createdAt - a.createdAt || b.sequence - a.sequence)
    .slice(0, 5),
)
const printerIssues = computed(
  () =>
    printers.value.filter(
      (printer) => printerState(printer, true) !== 'available',
    ).length,
)
const defaultPrinter = computed(() => {
  const printer = printers.value.find((item) => item.isDefault)
  return (
    printer?.displayName ||
    printer?.name ||
    trans('client.overview.noDefaultPrinter')
  )
})
const serviceLabels = {
  loading: 'client.overview.waitingForService',
  running: 'client.overview.running',
  unavailable: 'client.overview.unavailable',
} as const

/** 服务状态徽标的三种主题；颜色沿用 TDesign 状态色的客户端预设。 */
const statusBadgeClasses = {
  loading: 'text-ink-dim bg-panel-2 border-edge-2',
  running:
    'text-client-success bg-client-success-soft border-client-success-soft-border',
  unavailable:
    'text-client-danger bg-client-danger-soft border-client-danger-soft-border',
} as const

/** 从当前队列快照派生今日量、成功率与平均耗时；无数据时展示占位符。 */
const stats = computed(() => {
  const now = jobsUpdatedAt.value || Date.now()
  const dayStart = new Date(now)
  dayStart.setHours(0, 0, 0, 0)
  let today = 0
  let finished = 0
  let success = 0
  let totalSeconds = 0
  let timed = 0
  for (const job of jobs.value) {
    if (job.createdAt >= dayStart.getTime()) {
      today += 1
    }
    if (isRunning(job)) {
      continue
    }
    const seconds = executionSeconds(job, now)
    if (seconds === undefined) {
      continue
    }
    finished += 1
    totalSeconds += seconds
    timed += 1
    if (job.status === 'submitted') {
      success += 1
    }
  }
  return {
    avgDuration: timed ? formatDuration(Math.round(totalSeconds / timed)) : '',
    successRate: finished ? `${Math.round((success / finished) * 100)}%` : '',
    today: String(today),
    total: String(jobs.value.length),
  }
})

/** 以分秒组合展示执行时长，不足一分钟时只显示秒。 */
function formatDuration(seconds: number): string {
  return seconds < 60
    ? trans('client.overview.stats.durationSeconds', { count: String(seconds) })
    : trans('client.overview.stats.durationMinutes', {
        minutes: String(Math.floor(seconds / 60)),
        seconds: String(seconds % 60),
      })
}

const copied = ref(false)
let copiedTimer: ReturnType<typeof setTimeout> | undefined

/** 复制服务地址到剪贴板；失败时按工作区消息提示后续做法。 */
async function copyAddress(): Promise<void> {
  const url = info.value?.url
  if (!url) {
    return
  }
  try {
    await navigator.clipboard.writeText(url)
  } catch {
    useInteraction().message.warning(trans('client.overview.copyFailed'))
    return
  }
  copied.value = true
  clearTimeout(copiedTimer)
  copiedTimer = setTimeout(() => {
    copied.value = false
  }, 1500)
}

onBeforeUnmount(() => {
  clearTimeout(copiedTimer)
})

/** 打开对应的工作区管理页。 */
function navigate(action: Parameters<typeof dispatchMenuAction>[0]): void {
  void run(() => dispatchMenuAction(action))
}

/** 更新指定卡片，不切换工作区。 */
async function refreshCard(target: 'jobs' | 'printers'): Promise<void> {
  const pending = target === 'jobs' ? refreshingJobs : refreshingDevices
  if (pending.value) {
    return
  }
  pending.value = true
  try {
    await run(target === 'jobs' ? refreshJobs : () => refreshPrinters(true))
  } finally {
    pending.value = false
  }
}

/** 允许在最近任务区域拖入本地模板文件。 */
function allowTemplateDrop(event: DragEvent): void {
  if (event.dataTransfer?.types.includes('Files')) {
    event.preventDefault()
    event.dataTransfer.dropEffect = quickPrint.value?.busy ? 'none' : 'copy'
  }
}

/** 交给快速打印入口统一校验拖入的模板。 */
function dropTemplate(event: DragEvent): void {
  const files = Array.from(event.dataTransfer?.files ?? [])
  if (files.length) {
    event.preventDefault()
    void quickPrint.value?.selectFiles(files)
  }
}

/** 从最近任务直接打开所选记录的详情。 */
function openJob(job: DesktopJob): void {
  void run(async () => {
    await dispatchMenuAction('jobs')
    requestedJobId.value = job.id
  })
}
</script>

<template>
  <div class="client-overview">
    <div class="client-overview__stats">
      <overview-stat
        :hint="trans('client.overview.stats.todayHint')"
        :label="trans('client.overview.stats.today')"
        :value="stats.today"
      />
      <overview-stat
        :hint="trans('client.overview.stats.successRateHint')"
        :label="trans('client.overview.stats.successRate')"
        :value="stats.successRate"
      />
      <overview-stat
        :hint="trans('client.overview.stats.avgDurationHint')"
        :label="trans('client.overview.stats.avgDuration')"
        :value="stats.avgDuration"
      />
      <overview-stat
        :hint="trans('client.overview.stats.totalHint')"
        :label="trans('client.overview.stats.total')"
        :value="stats.total"
      />
    </div>

    <div class="client-overview__summary">
      <overview-card
        :title="trans('client.overview.service')"
        title-id="overview-service"
      >
        <template #actions>
          <overview-link @click="navigate('connection')">
            {{ trans('client.overview.links.connection') }}
          </overview-link>
        </template>
        <dl class="m-0 grid">
          <div
            class="flex h-10 min-w-0 items-center justify-between gap-2 not-first:border-t not-first:border-edge not-first:border-dashed"
          >
            <dt class="shrink-0 text-ink-dim text-client-body-md">
              {{ trans('client.overview.serviceStatus') }}
            </dt>
            <dd
              class="m-0 min-w-0 overflow-hidden text-end whitespace-nowrap text-ellipsis text-client-body-md font-medium tabular-nums text-ink"
            >
              <span
                class="inline-flex items-center gap-1.5 rounded-full border px-[9px] py-[2px] text-client-body-sm font-medium"
                :class="statusBadgeClasses[serviceStatus]"
              >
                <span
                  aria-hidden="true"
                  class="relative size-1.5 rounded-full bg-current motion-safe:after:absolute motion-safe:after:inset-0 motion-safe:after:rounded-[inherit] motion-safe:after:bg-current motion-safe:after:content-[''] motion-safe:after:animate-client-breathe"
                ></span>
                {{ trans(serviceLabels[serviceStatus]) }}
              </span>
            </dd>
          </div>
          <div
            class="flex h-10 min-w-0 items-center justify-between gap-2 not-first:border-t not-first:border-edge not-first:border-dashed"
          >
            <dt class="shrink-0 text-ink-dim text-client-body-md">
              {{ trans('client.overview.onlineCount') }}
            </dt>
            <dd
              v-if="info"
              class="m-0 min-w-0 overflow-hidden text-end whitespace-nowrap text-ellipsis text-client-body-md font-medium tabular-nums text-ink"
            >
              {{ info.connections }}
            </dd>
            <dd v-else><client-empty-value /></dd>
          </div>
          <div
            class="flex h-10 min-w-0 items-center justify-between gap-2 not-first:border-t not-first:border-edge not-first:border-dashed"
          >
            <dt class="shrink-0 text-ink-dim text-client-body-md">
              {{ trans('client.overview.pairedCount') }}
            </dt>
            <dd
              v-if="info"
              class="m-0 min-w-0 overflow-hidden text-end whitespace-nowrap text-ellipsis text-client-body-md font-medium tabular-nums text-ink"
            >
              {{ info.trusts.length }}
            </dd>
            <dd v-else><client-empty-value /></dd>
          </div>
        </dl>
        <template #footer>
          <div
            v-if="serviceStatus === 'unavailable' || pairingApproval"
            class="flex min-w-0 flex-wrap items-center gap-2"
          >
            <t-button
              v-if="serviceStatus === 'unavailable'"
              size="small"
              variant="outline"
              @click="run(reconnectService)"
            >
              {{ trans('client.overview.retryService') }}
            </t-button>
            <overview-link v-else @click="navigate('connection')">
              {{ trans('client.connection.pending') }}
            </overview-link>
          </div>
          <div
            v-else-if="info?.url"
            class="flex min-w-0 flex-wrap items-center gap-2"
          >
            <span
              class="shrink-0 text-client-ink-placeholder text-client-body-sm @max-[15.5rem]/overview-card:hidden"
            >
              {{ trans('client.overview.serviceAddress') }}
            </span>
            <span
              class="min-w-0 flex-1 overflow-hidden rounded-md border border-edge-2 bg-panel px-2 py-[3px] text-ink-dim text-client-body-sm font-client-mono whitespace-nowrap text-ellipsis"
              data-selectable-text
            >
              {{ info.url }}
            </span>
            <t-tooltip
              :content="
                copied
                  ? trans('client.overview.copied')
                  : trans('client.overview.copyAddress')
              "
            >
              <t-button
                class="overview-foot__action"
                :class="{ 'overview-foot__action--copied': copied }"
                shape="square"
                size="small"
                variant="outline"
                :aria-label="trans('client.overview.copyAddress')"
                @click="copyAddress"
              >
                <template #icon>
                  <client-icon
                    :name="copied ? 'check' : 'copy'"
                    class="size-4"
                  />
                </template>
              </t-button>
            </t-tooltip>
            <span aria-live="polite" class="sr-only">
              {{ copied ? trans('client.overview.copied') : '' }}
            </span>
          </div>
          <div v-else class="flex min-w-0 flex-wrap items-center gap-2">
            <span
              class="inline-flex flex-1 items-center justify-center gap-1.5 text-client-ink-placeholder text-client-body-sm"
            >
              {{ trans('client.overview.waitingForService') }}
            </span>
          </div>
        </template>
      </overview-card>

      <overview-card
        :title="trans('client.overview.printers')"
        title-id="overview-printers"
        flush-footer
      >
        <template #actions>
          <overview-link @click="navigate('printers')">
            {{ trans('client.overview.links.printers') }}
          </overview-link>
        </template>
        <dl v-if="printersStatus === 'ready'" class="m-0 grid">
          <div
            class="flex h-10 min-w-0 items-center justify-between gap-2 not-first:border-t not-first:border-edge not-first:border-dashed"
          >
            <dt class="shrink-0 text-ink-dim text-client-body-md">
              {{ trans('client.overview.detectedPrinters') }}
            </dt>
            <dd
              class="m-0 min-w-0 overflow-hidden text-end whitespace-nowrap text-ellipsis text-client-body-md font-medium tabular-nums text-ink"
            >
              {{ printers.length }}
            </dd>
          </div>
          <div
            class="flex h-10 min-w-0 items-center justify-between gap-2 not-first:border-t not-first:border-edge not-first:border-dashed"
          >
            <dt class="shrink-0 text-ink-dim text-client-body-md">
              {{ trans('client.overview.reportedPrinterIssues') }}
            </dt>
            <dd
              class="m-0 min-w-0 overflow-hidden text-end whitespace-nowrap text-ellipsis text-client-body-md font-medium tabular-nums text-ink"
            >
              {{ printerIssues }}
            </dd>
          </div>
          <div
            class="flex h-10 min-w-0 items-center justify-between gap-2 not-first:border-t not-first:border-edge not-first:border-dashed"
          >
            <dt class="shrink-0 text-ink-dim text-client-body-md">
              {{ trans('client.overview.defaultPrinterLabel') }}
            </dt>
            <dd
              class="m-0 min-w-0 overflow-hidden text-end whitespace-nowrap text-ellipsis text-client-body-md font-medium tabular-nums text-ink"
              :title="defaultPrinter"
            >
              {{ defaultPrinter }}
            </dd>
          </div>
        </dl>
        <p v-else class="m-0 py-3 text-ink-dim text-client-body-md">
          {{
            printersStatus === 'loading'
              ? trans('client.overview.printersLoading')
              : trans('client.overview.printersUnavailable')
          }}
        </p>
        <template #footer>
          <div
            class="flex min-h-11 w-full cursor-pointer items-center justify-center gap-1.5 text-client-ink-placeholder text-client-body-sm hover:bg-client-surface-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
            :aria-busy="refreshingDevices"
            :aria-disabled="refreshingDevices"
            role="button"
            tabindex="0"
            @click="refreshCard('printers')"
            @keydown.enter.prevent="refreshCard('printers')"
            @keydown.space.prevent
            @keyup.space.prevent="refreshCard('printers')"
          >
            <t-loading v-if="refreshingDevices" size="small" />
            <client-icon v-else class="size-4" name="refresh" />
            {{ trans('client.printers.refresh') }}
          </div>
        </template>
      </overview-card>

      <overview-card
        :title="trans('client.jobs.queue')"
        title-id="overview-queue"
      >
        <template #actions>
          <overview-link @click="navigate('queue')">
            {{ trans('client.overview.links.jobs') }}
          </overview-link>
        </template>
        <dl v-if="jobsStatus === 'ready'" class="m-0 grid">
          <div
            class="flex h-10 min-w-0 items-center justify-between gap-2 not-first:border-t not-first:border-edge not-first:border-dashed"
          >
            <dt class="shrink-0 text-ink-dim text-client-body-md">
              {{ trans('client.overview.activeJobs') }}
            </dt>
            <dd
              class="m-0 min-w-0 overflow-hidden text-end whitespace-nowrap text-ellipsis text-client-body-md font-medium tabular-nums text-ink"
            >
              {{ jobCounts.active }}
            </dd>
          </div>
          <div
            class="flex h-10 min-w-0 items-center justify-between gap-2 not-first:border-t not-first:border-edge not-first:border-dashed"
          >
            <dt class="shrink-0 text-ink-dim text-client-body-md">
              {{ trans('client.overview.doneJobs') }}
            </dt>
            <dd
              class="m-0 min-w-0 overflow-hidden text-end whitespace-nowrap text-ellipsis text-client-body-md font-medium tabular-nums text-ink"
            >
              {{ jobCounts.done }}
            </dd>
          </div>
          <div
            class="flex h-10 min-w-0 items-center justify-between gap-2 not-first:border-t not-first:border-edge not-first:border-dashed"
          >
            <dt class="shrink-0 text-ink-dim text-client-body-md">
              {{ trans('client.overview.issueJobs') }}
            </dt>
            <dd
              class="m-0 min-w-0 overflow-hidden text-end whitespace-nowrap text-ellipsis text-client-body-md font-medium tabular-nums text-ink"
            >
              {{ jobCounts.issues }}
            </dd>
          </div>
        </dl>
        <p v-else class="m-0 py-3 text-ink-dim text-client-body-md">
          {{
            jobsStatus === 'loading'
              ? trans('client.overview.jobsLoading')
              : trans('client.overview.jobsUnavailable')
          }}
        </p>
        <template #footer>
          <div
            v-if="jobsStatus !== 'ready'"
            class="flex min-w-0 flex-wrap items-center gap-2"
          >
            <t-button
              :loading="refreshingJobs"
              size="small"
              variant="outline"
              @click="refreshCard('jobs')"
            >
              <template #icon>
                <client-icon class="size-3.5" name="refresh" />
              </template>
              {{ trans('client.jobs.refresh') }}
            </t-button>
          </div>
          <div v-else class="flex min-w-0 flex-wrap items-center gap-2">
            <overview-link
              v-if="jobCounts.issues"
              @click="navigate('job-issues')"
            >
              {{ trans('client.overview.viewIssues') }}
            </overview-link>
            <span
              v-else-if="jobCounts.active"
              class="inline-flex flex-1 items-center justify-center gap-1.5 text-client-ink-placeholder text-client-body-sm"
            >
              <client-icon class="size-4" name="print" />
              {{
                trans('client.overview.queueActive', {
                  count: String(jobCounts.active),
                })
              }}
            </span>
            <span
              v-else
              class="inline-flex flex-1 items-center justify-center gap-1.5 text-client-ink-placeholder text-client-body-sm"
            >
              <client-icon class="size-4" name="print" />
              {{ trans('client.overview.queueIdle') }}
            </span>
          </div>
        </template>
      </overview-card>
    </div>

    <section
      aria-labelledby="overview-recent"
      class="grid min-w-0 gap-3"
      @dragover="allowTemplateDrop"
      @drop="dropTemplate"
    >
      <client-heading
        :title="trans('client.overview.recentJobs')"
        title-id="overview-recent"
      >
        <div class="flex flex-wrap justify-end gap-x-3 gap-y-1">
          <overview-link
            ref="quickPrintAction"
            :disabled="quickPrint?.busy"
            @click="quickPrint?.open()"
          >
            {{ trans('client.quickPrint.title') }}
          </overview-link>
          <overview-link @click="navigate('jobs')">
            {{ trans('client.overview.viewJobs') }}
          </overview-link>
        </div>
      </client-heading>
      <quick-print-controls
        ref="quickPrint"
        :workspace="workspace"
        @restore-focus="quickPrintAction?.focus()"
      />
      <recent-jobs-table
        :trusts="info?.trusts"
        :jobs="recentJobs"
        :status="jobsStatus"
        @open="openJob"
      />
    </section>
  </div>
</template>

<style scoped>
.client-overview {
  --overview-gap: var(--spacing-client-gutter-l);
  container: client-overview / inline-size;
  display: grid;
  min-inline-size: 0;
  gap: var(--overview-gap);
}

.client-overview__stats {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--overview-gap);
}

.client-overview__summary {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--overview-gap);
}

/* 复制成功态作用在 TDesign 按钮内部状态上，无法用工具类表达。 */
.overview-foot__action--copied:not(.t-is-disabled) {
  color: var(--color-client-success);
}

@container client-overview (32rem <= width < 48rem) {
  .client-overview__summary {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .client-overview__summary > :last-child {
    grid-column: 1 / -1;
  }
}

@container client-overview (min-width: 40rem) {
  .client-overview__stats {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}

/* 三列摘要需要约 15.5rem 的单卡宽度，避免脚注按钮被挤出卡片。 */
@container client-overview (min-width: 48rem) {
  .client-overview__summary {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
</style>
