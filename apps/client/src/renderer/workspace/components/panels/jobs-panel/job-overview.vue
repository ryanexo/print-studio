<script setup lang="ts">
import type { DesktopJob } from '@/shared/contracts'

import ClientIcon from '@/renderer/ui/client-icon.vue'

import type { JobOverviewState, JobTab } from '../../../job-console'
import type { Metric } from './use-job-list'

import { jobOverviewState, jobStatusTheme } from '../../../job-console'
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
    class="grid grid-cols-[repeat(auto-fit,minmax(min(100%,112px),1fr))] gap-2"
  >
    <t-button
      v-for="metric in metrics"
      :key="metric"
      :data-job-metric="metric"
      class="h-auto! min-h-[62px] justify-start! px-3! py-1.5! text-left aria-pressed:border-[var(--td-brand-color)]! aria-pressed:bg-[var(--td-brand-color-light)]! [&_.t-button__text]:grid!"
      variant="outline"
      :theme="metric === 'failed' && counts.failed ? 'danger' : 'default'"
      :aria-pressed="
        metric === 'all'
          ? tab === 'all' && statusFilter === 'all'
          : statusFilter === metric
      "
      @click="emit('selectMetric', metric)"
    >
      <span class="text-xs">{{ label(`metrics.${metric}`) }}</span>
      <strong class="text-xl font-semibold tabular-nums">
        {{ ready ? counts[metric] : '—' }}
      </strong>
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
          <strong class="min-w-0 flex-1 truncate" :title="jobTitle(job)">
            {{ jobTitle(job) }}
          </strong>
          <t-tag size="small" variant="light" :theme="jobStatusTheme(job)">
            {{ label(`overviewStatus.${jobOverviewState(job)}`) }}
          </t-tag>
          <t-button
            variant="text"
            @click="openDetails(job, $event.currentTarget)"
          >
            {{ label('details') }}
          </t-button>
        </div>
        <span class="truncate text-xs text-ink-dim" :title="job.printerName">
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
