<script setup lang="ts">
import type { JobOverviewState, JobTab } from '@/renderer/workspace/job-console'
import type { DesktopJob } from '@/shared/contracts'

import { ClientEmptyValue, ClientTooltip } from '@/renderer/ui'
import ClientIcon from '@/renderer/ui/client-icon.vue'
import {
  jobOverviewState,
  jobStatusTheme,
} from '@/renderer/workspace/job-console'

import type { Metric } from './use-job-list'

import { useJobActions } from './job-actions-context'
import { jobTitle, label } from './job-labels'
import JobProgress from './job-progress.vue'
import { metrics } from './use-job-list'

/** 显示任务指标和执行中的任务。 */
defineProps<{
  counts: Record<JobOverviewState | JobTab, number>
  device: (job: DesktopJob) => string
  liveJobs: DesktopJob[]
  printerLabel: (job: DesktopJob) => string
  ready: boolean
  statusFilter: 'all' | JobOverviewState
  tab: JobTab
}>()
const emit = defineEmits<{ selectMetric: [metric: Metric] }>()
const { openDetails } = useJobActions()
</script>

<template>
  <div
    class="grid grid-cols-[repeat(auto-fit,minmax(min(100%,8rem),1fr))] gap-2"
  >
    <t-button
      v-for="metric in metrics"
      :key="metric"
      :data-job-metric="metric"
      class="h-auto! justify-start! px-3! py-2! text-left aria-pressed:border-[var(--td-brand-color)]! aria-pressed:bg-[var(--td-brand-color-light)]!"
      variant="outline"
      :theme="metric === 'failed' && counts.failed ? 'danger' : 'default'"
      :aria-pressed="tab === 'all' && statusFilter === metric"
      @click="emit('selectMetric', metric)"
    >
      <span class="grid gap-1">
        <span class="text-xs">{{ label(`metrics.${metric}`) }}</span>
        <strong
          v-if="ready"
          class="text-xl leading-tight font-semibold tabular-nums"
        >
          {{ counts[metric] }}
        </strong>
        <client-empty-value v-else class="leading-tight" />
      </span>
    </t-button>
  </div>
  <t-card
    v-if="ready && liveJobs.length"
    :title="label('executing')"
    aria-live="polite"
  >
    <div class="grid gap-2">
      <article v-for="job in liveJobs" :key="job.id" class="grid gap-1.5">
        <div class="flex items-center gap-2">
          <client-icon name="print" class="size-4 shrink-0 text-accent" />
          <strong class="min-w-0 flex-1 truncate">{{ jobTitle(job) }}</strong>
          <t-tag variant="light" :theme="jobStatusTheme(job)">
            {{ label(`overviewStatus.${jobOverviewState(job)}`) }}
          </t-tag>
          <client-tooltip :content="jobTitle(job)">
            <t-button
              variant="text"
              @click="openDetails(job, $event.currentTarget)"
            >
              {{ label('details') }}
            </t-button>
          </client-tooltip>
        </div>
        <span class="[overflow-wrap:anywhere] text-xs text-ink-dim">
          {{ printerLabel(job) }} · {{ label(`device.${device(job)}`) }}
        </span>
        <job-progress :label="label('progress')" />
        <div class="flex justify-between gap-2 text-xs text-ink-muted">
          <span>{{ label('currentPageUnavailable') }}</span>
          <span>{{ label('remainingUnavailable') }}</span>
        </div>
      </article>
    </div>
  </t-card>
</template>
