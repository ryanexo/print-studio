<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'

import type { DesktopJob } from '@/shared/contracts'

import { trans } from '@/renderer/locales/runtime'
import ClientEmptyValue from '@/renderer/ui/client-empty-value.vue'
import ClientIcon from '@/renderer/ui/client-icon.vue'

import type { useDesktopWorkspace } from '../../composables/use-desktop-workspace'

import { useInteraction } from '../../interaction'
import {
  executionSeconds,
  isRunning,
  jobCategory,
  jobState,
  jobStatusTheme,
  printerState,
} from '../../job-console'
import { jobTitle } from './jobs-panel/job-labels'
import OverviewCard from './overview-card.vue'
import OverviewStat from './overview-stat.vue'
import QuickPrintCard from './quick-print-card.vue'

/** 将设备、连接和任务状态分组；异常的恢复操作留在对应卡片脚注。 */
const props = defineProps<{
  workspace: ReturnType<typeof useDesktopWorkspace>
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
const quickPrint = ref<InstanceType<typeof QuickPrintCard>>()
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
          <t-button
            size="small"
            theme="primary"
            variant="text"
            @click="navigate('connection')"
          >
            {{ trans('client.overview.links.connection') }}
          </t-button>
        </template>
        <dl class="overview-rows">
          <div>
            <dt>{{ trans('client.overview.serviceStatus') }}</dt>
            <dd>
              <span
                class="overview-badge"
                :class="`overview-badge--${serviceStatus}`"
              >
                <span aria-hidden="true" class="overview-badge__dot"></span>
                {{ trans(serviceLabels[serviceStatus]) }}
              </span>
            </dd>
          </div>
          <div>
            <dt>{{ trans('client.overview.onlineCount') }}</dt>
            <dd v-if="info" class="tabular-nums">
              {{ info.connections }}
            </dd>
            <dd v-else><client-empty-value /></dd>
          </div>
          <div>
            <dt>{{ trans('client.overview.pairedCount') }}</dt>
            <dd v-if="info" class="tabular-nums">
              {{ info.trusts.length }}
            </dd>
            <dd v-else><client-empty-value /></dd>
          </div>
        </dl>
        <template #footer>
          <div
            v-if="serviceStatus === 'unavailable' || pairingApproval"
            class="overview-foot"
          >
            <t-button
              v-if="serviceStatus === 'unavailable'"
              size="small"
              variant="outline"
              @click="run(reconnectService)"
            >
              {{ trans('client.overview.retryService') }}
            </t-button>
            <t-button
              v-else
              size="small"
              theme="primary"
              variant="text"
              @click="navigate('connection')"
            >
              {{ trans('client.connection.pending') }}
            </t-button>
          </div>
          <div v-else-if="info?.url" class="overview-foot">
            <span class="overview-foot__label">
              {{ trans('client.overview.serviceAddress') }}
            </span>
            <span class="overview-foot__mono" data-selectable-text>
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
          <div v-else class="overview-foot">
            <span class="overview-foot__empty">
              {{ trans('client.overview.waitingForService') }}
            </span>
          </div>
        </template>
      </overview-card>

      <overview-card
        :title="trans('client.overview.printers')"
        title-id="overview-printers"
      >
        <template #actions>
          <t-button
            size="small"
            theme="primary"
            variant="text"
            @click="navigate('printers')"
          >
            {{ trans('client.overview.links.printers') }}
          </t-button>
        </template>
        <dl v-if="printersStatus === 'ready'" class="overview-rows">
          <div>
            <dt>{{ trans('client.overview.detectedPrinters') }}</dt>
            <dd>{{ printers.length }}</dd>
          </div>
          <div>
            <dt>{{ trans('client.overview.reportedPrinterIssues') }}</dt>
            <dd>{{ printerIssues }}</dd>
          </div>
          <div>
            <dt>{{ trans('client.overview.defaultPrinterLabel') }}</dt>
            <dd :title="defaultPrinter">{{ defaultPrinter }}</dd>
          </div>
        </dl>
        <p v-else class="overview-rows__note">
          {{
            trans(
              printersStatus === 'loading'
                ? 'client.overview.printersLoading'
                : 'client.overview.printersUnavailable',
            )
          }}
        </p>
        <template #footer>
          <div class="overview-foot">
            <t-button
              :loading="refreshingDevices"
              size="small"
              variant="outline"
              @click="refreshCard('printers')"
            >
              <template #icon>
                <client-icon class="size-3.5" name="refresh" />
              </template>
              {{ trans('client.printers.refresh') }}
            </t-button>
          </div>
        </template>
      </overview-card>

      <overview-card
        :title="trans('client.jobs.queue')"
        title-id="overview-queue"
      >
        <template #actions>
          <t-button
            size="small"
            theme="primary"
            variant="text"
            @click="navigate('queue')"
          >
            {{ trans('client.overview.links.jobs') }}
          </t-button>
        </template>
        <dl v-if="jobsStatus === 'ready'" class="overview-rows">
          <div>
            <dt>{{ trans('client.overview.activeJobs') }}</dt>
            <dd>{{ jobCounts.active }}</dd>
          </div>
          <div>
            <dt>{{ trans('client.overview.doneJobs') }}</dt>
            <dd>{{ jobCounts.done }}</dd>
          </div>
          <div>
            <dt>{{ trans('client.overview.issueJobs') }}</dt>
            <dd>{{ jobCounts.issues }}</dd>
          </div>
        </dl>
        <p v-else class="overview-rows__note">
          {{
            trans(
              jobsStatus === 'loading'
                ? 'client.overview.jobsLoading'
                : 'client.overview.jobsUnavailable',
            )
          }}
        </p>
        <template #footer>
          <div v-if="jobsStatus !== 'ready'" class="overview-foot">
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
          <div v-else class="overview-foot">
            <t-button
              v-if="jobCounts.issues"
              size="small"
              theme="primary"
              variant="text"
              @click="navigate('job-issues')"
            >
              {{ trans('client.overview.viewIssues') }}
            </t-button>
            <span v-else-if="jobCounts.active" class="overview-foot__empty">
              <client-icon class="size-4" name="print" />
              {{
                trans('client.overview.queueActive', {
                  count: String(jobCounts.active),
                })
              }}
            </span>
            <span v-else class="overview-foot__empty">
              <client-icon class="size-4" name="print" />
              {{ trans('client.overview.queueIdle') }}
            </span>
          </div>
        </template>
      </overview-card>
    </div>

    <div class="client-overview__work">
      <quick-print-card ref="quickPrint" :workspace="workspace" />
      <overview-card
        :title="trans('client.overview.recentJobs')"
        title-id="overview-recent"
        flush
      >
        <template #actions>
          <t-button
            size="small"
            theme="primary"
            variant="text"
            @click="navigate('jobs')"
          >
            {{ trans('client.overview.viewJobs') }}
          </t-button>
        </template>
        <div
          v-if="jobsStatus === 'ready' && recentJobs.length"
          class="overview-table"
        >
          <div class="overview-table__grid">
            <div aria-hidden="true" class="overview-table__head">
              <span>{{ trans('client.overview.columns.job') }}</span>
              <span class="overview-table__printer">
                {{ trans('client.overview.columns.printer') }}
              </span>
              <span>{{ trans('client.overview.columns.status') }}</span>
              <span></span>
            </div>
            <button
              v-for="job in recentJobs"
              :key="job.id"
              type="button"
              class="overview-table__row"
              @click="openJob(job)"
            >
              <span class="truncate font-medium" :title="jobTitle(job)">
                {{ jobTitle(job) }}
              </span>
              <span
                class="overview-table__printer truncate text-ink-dim"
                :title="job.printerName"
              >
                {{ job.printerName }}
              </span>
              <t-tag :theme="jobStatusTheme(job)" variant="light">
                {{ trans('client.jobs.status.' + jobState(job)) }}
              </t-tag>
              <client-icon
                name="chevron"
                class="overview-table__chevron size-4 text-ink-dim"
              />
            </button>
          </div>
        </div>
        <t-loading
          v-else-if="jobsStatus === 'loading'"
          class="block px-4 py-5"
          :text="trans('client.overview.jobsLoading')"
        />
        <t-alert
          v-else-if="jobsStatus === 'unavailable'"
          class="mx-4 my-3"
          theme="warning"
          :message="trans('client.overview.jobsUnavailable')"
        />
        <t-empty v-else class="px-4 py-5" :title="trans('client.jobs.empty')">
          <template #action>
            <t-button
              theme="primary"
              variant="text"
              @click="quickPrint?.chooseFile()"
            >
              {{ trans('client.overview.startPrint') }}
            </t-button>
          </template>
        </t-empty>
      </overview-card>
    </div>
  </div>
</template>

<style scoped>
.client-overview {
  --overview-gap: var(--td-comp-margin-l);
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

.client-overview__summary,
.client-overview__work {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--overview-gap);
}

/* 与参考稿一致的概览行：统一行高、字号与虚线分隔。 */
.overview-rows {
  display: grid;
  margin: 0;
}

.overview-rows > div {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--td-comp-margin-s);
  block-size: 2.5rem;
  min-inline-size: 0;
}

.overview-rows > div + div {
  border-block-start: 1px dashed var(--td-border-level-1-color);
}

.overview-rows dt {
  flex-shrink: 0;
  color: var(--td-text-color-secondary);
  font-size: var(--td-font-size-body-medium);
}

.overview-rows dd {
  min-inline-size: 0;
  margin: 0;
  overflow: hidden;
  font-size: var(--td-font-size-body-medium);
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  color: var(--td-text-color-primary);
  text-align: end;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.overview-rows__note {
  margin: 0;
  padding-block: var(--td-comp-margin-m);
  color: var(--td-text-color-secondary);
  font-size: var(--td-font-size-body-medium);
}

/* 服务状态徽标；运行中呼吸点仅在允许动效时启用。 */
.overview-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 2px 9px;
  border: 1px solid transparent;
  border-radius: 999px;
  font-size: var(--td-font-size-body-small);
  font-weight: 500;
}

.overview-badge__dot {
  position: relative;
  inline-size: 6px;
  block-size: 6px;
  border-radius: 50%;
  background: currentColor;
}

.overview-badge--running {
  color: var(--td-success-color);
  background: var(--td-success-color-1);
  border-color: var(--td-success-color-2);
}

.overview-badge--unavailable {
  color: var(--td-danger-color);
  background: var(--td-danger-color-1);
  border-color: var(--td-danger-color-2);
}

.overview-badge--loading {
  color: var(--td-text-color-secondary);
  background: var(--td-bg-color-secondarycontainer);
  border-color: var(--td-border-level-2-color);
}

@media (prefers-reduced-motion: no-preference) {
  .overview-badge--running .overview-badge__dot::after {
    position: absolute;
    inset: 0;
    border-radius: inherit;
    background: currentColor;
    content: '';
    animation: overview-badge-breathe 2.4s ease-out infinite;
  }
}

@keyframes overview-badge-breathe {
  from {
    opacity: 0.45;
    transform: scale(1);
  }

  75%,
  to {
    opacity: 0;
    transform: scale(2.2);
  }
}

/* 脚注为辅助信息条：地址、恢复操作或空闲提示；窄卡时按钮换行不溢出。 */
.overview-foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--td-comp-margin-s);
  min-inline-size: 0;
}

.overview-foot__label {
  flex-shrink: 0;
  color: var(--td-text-color-placeholder);
  font-size: var(--td-font-size-body-small);
}

.overview-foot__mono {
  flex: 1;
  min-inline-size: 0;
  overflow: hidden;
  padding: 3px 8px;
  background: var(--td-bg-color-container);
  border: 1px solid var(--td-border-level-2-color);
  border-radius: var(--td-radius-default);
  color: var(--td-text-color-secondary);
  font-family: ui-monospace, 'Cascadia Mono', Consolas, monospace;
  font-size: var(--td-font-size-body-small);
  white-space: nowrap;
  text-overflow: ellipsis;
}

.overview-foot__action--copied:not(.t-is-disabled) {
  color: var(--td-success-color);
}

.overview-foot__empty {
  display: inline-flex;
  flex: 1;
  align-items: center;
  justify-content: center;
  gap: 6px;
  color: var(--td-text-color-placeholder);
  font-size: var(--td-font-size-body-small);
}

/* 窄卡片中隐藏脚注标签，让地址等内容占据主要宽度。 */
@container overview-card (max-width: 15.5rem) {
  .overview-foot__label {
    display: none;
  }
}

/* 最近任务以 subgrid 模拟表格；所有行共享同一轨道尺寸，列随内容自动对齐。 */
.overview-table {
  container: overview-table / inline-size;
}

.overview-table__grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
}

.overview-table__head,
.overview-table__row {
  display: grid;
  grid-column: 1 / -1;
  grid-template-columns: subgrid;
  align-items: center;
  gap: var(--td-comp-margin-s);
  padding-inline: var(--td-comp-paddingLR-l);
}

.overview-table__head {
  min-block-size: 2rem;
  background: var(--td-bg-color-secondarycontainer);
  color: var(--td-text-color-secondary);
  font-size: var(--td-font-size-body-small);
}

.overview-table__row {
  inline-size: 100%;
  min-block-size: 2.75rem;
  border: 0;
  background: transparent;
  color: inherit;
  font-size: var(--td-font-size-body-medium);
  text-align: start;
  cursor: pointer;
}

.overview-table__row + .overview-table__row {
  border-block-start: 1px solid var(--td-border-level-1-color);
}

.overview-table__row:is(:hover, :focus-visible) {
  background: var(--td-bg-color-container-hover);
}

@media (prefers-reduced-motion: no-preference) {
  .overview-table__row {
    animation: overview-row-in 0.2s ease;
  }
}

@keyframes overview-row-in {
  from {
    opacity: 0;
    transform: translateY(4px);
  }
}

.overview-table__chevron {
  transition: transform 0.15s ease;
}

.overview-table__row:is(:hover, :focus-visible) .overview-table__chevron {
  transform: translateX(2px);
}

@media (prefers-reduced-motion: reduce) {
  .overview-table__chevron {
    transition: none;
  }
}

.overview-table__printer {
  display: none;
}

@container overview-table (min-width: 19rem) {
  .overview-table__grid {
    grid-template-columns: minmax(0, 1fr) minmax(0, 0.75fr) auto auto;
  }

  .overview-table__printer {
    display: block;
  }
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

@container client-overview (min-width: 42rem) {
  .client-overview__work {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
