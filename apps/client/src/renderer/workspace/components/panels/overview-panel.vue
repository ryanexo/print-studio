<script setup lang="ts">
import { computed } from 'vue'

import { trans } from '@/renderer/locales/runtime'
import { ClientBadge, ClientButton, ClientHint } from '@/renderer/ui'
import ClientIcon from '@/renderer/ui/client-icon.vue'

import type { useDesktopWorkspace } from '../../composables/use-desktop-workspace'

const props = defineProps<{
  workspace: ReturnType<typeof useDesktopWorkspace>
}>()
const {
  dispatchMenuAction,
  info,
  jobs,
  jobsStatus,
  printers,
  printersStatus,
  run,
  serviceStatus,
} = props.workspace
const activeJobs = computed(() =>
  jobs.value.filter((job) =>
    ['queued', 'rendering', 'submitting'].includes(job.status),
  ),
)
const attentionJobs = computed(() =>
  jobs.value.filter((job) =>
    ['canceled', 'failed', 'unknown'].includes(job.status),
  ),
)
const defaultPrinter = computed(() =>
  printers.value.find((printer) => printer.isDefault),
)
const jobsDetail = computed(() => {
  if (jobsStatus.value === 'ready') {
    return trans('client.overview.attentionJobs', {
      count: String(attentionJobs.value.length),
    })
  }
  return trans(
    jobsStatus.value === 'unavailable'
      ? 'client.overview.jobsUnavailable'
      : 'client.overview.jobsLoading',
  )
})
const jobsEmptyLabel = computed(() => {
  if (jobsStatus.value === 'ready') {
    return trans('client.jobs.empty')
  }
  return jobsDetail.value
})
const metrics = computed(() => {
  let serviceLabel = trans('client.workspace.statusLoading')
  let serviceDetail = trans('client.overview.waitingForService')
  if (serviceStatus.value === 'running') {
    serviceLabel = trans('client.overview.running')
    serviceDetail = info.value?.url ?? '—'
  } else if (serviceStatus.value === 'unavailable') {
    serviceLabel = trans('client.overview.unavailable')
    serviceDetail = trans('client.overview.checkService')
  }
  let webValue = '—'
  let webDetail = trans('client.overview.waitingForService')
  if (info.value) {
    webValue = String(info.value.connections)
    webDetail = trans(
      info.value.connections
        ? 'client.overview.webConnected'
        : 'client.overview.webWaiting',
    )
  } else if (serviceStatus.value === 'unavailable') {
    webDetail = trans('client.overview.checkService')
  }
  let printerValue = '—'
  let printerDetail = trans('client.overview.printersLoading')
  if (printersStatus.value === 'ready') {
    printerValue = String(printers.value.length)
    printerDetail =
      defaultPrinter.value?.displayName ||
      defaultPrinter.value?.name ||
      trans('client.overview.noDefaultPrinter')
  } else if (printersStatus.value === 'unavailable') {
    printerDetail = trans('client.overview.printersUnavailable')
  }
  return [
    {
      action: 'connection' as const,
      detail: serviceDetail,
      iconName: 'connection' as const,
      label: trans('client.overview.service'),
      tone: serviceStatus.value === 'running' ? 'success' : 'warning',
      value: serviceLabel,
    },
    {
      action: 'connection' as const,
      detail: webDetail,
      iconName: 'connection' as const,
      label: trans('client.overview.webConnections'),
      tone: 'accent',
      value: webValue,
    },
    {
      action: 'printers' as const,
      detail: printerDetail,
      iconName: 'print' as const,
      label: trans('client.overview.printers'),
      tone: 'neutral',
      value: printerValue,
    },
    {
      action: 'jobs' as const,
      detail: jobsDetail.value,
      iconName: 'task' as const,
      label: trans('client.overview.activeJobs'),
      tone: attentionJobs.value.length ? 'warning' : 'neutral',
      value:
        jobsStatus.value === 'ready' ? String(activeJobs.value.length) : '—',
    },
  ]
})

function navigate(action: 'connection' | 'jobs' | 'printers'): void {
  void run(() => dispatchMenuAction(action))
}
</script>

<template>
  <section
    class="flex min-h-16 items-center justify-between gap-6 border-b border-edge pb-2"
  >
    <div>
      <h2 class="my-1.25 text-[18px] font-[650]">
        {{ trans('client.overview.title') }}
      </h2>
      <p class="m-0 text-[12px] text-ink-muted">
        {{ trans('client.overview.description') }}
      </p>
    </div>
    <div class="flex flex-none flex-wrap gap-2">
      <client-button
        :label="trans('client.overview.connectWeb')"
        primary
        @click="navigate('connection')"
      />
    </div>
  </section>
  <div
    class="grid grid-cols-[minmax(0,1fr)_360px] gap-4 [@media(max-width:800px)]:grid-cols-1"
  >
    <section class="client__recent-jobs min-h-[230px] min-w-0 py-4.5">
      <div class="flex min-h-11.5 items-start justify-between gap-3">
        <div>
          <h2 class="m-0 text-[14px] font-[650]">
            {{ trans('client.overview.recentJobs') }}
          </h2>
          <p class="mt-1 mb-0 text-[12px] text-ink-muted">
            {{ trans('client.overview.recentJobsDescription') }}
          </p>
        </div>
        <client-button
          :label="trans('client.overview.viewJobs')"
          text
          @click="navigate('jobs')"
        />
      </div>
      <template v-if="jobsStatus === 'ready' && jobs.length">
        <article
          v-for="job in jobs.slice(0, 5)"
          :key="job.id"
          class="flex items-center justify-between gap-4 border-b border-edge py-3.5 last:border-b-0 last:pb-0"
        >
          <span
            class="grid size-7 flex-none place-items-center rounded-[5px] bg-panel-2 text-ink-muted"
          >
            <client-icon class="size-[15px]" name="task" />
          </span>
          <div class="grid min-w-0 gap-1 [overflow-wrap:anywhere]">
            <strong>{{ job.printerName }}</strong>
            <small class="text-ink-muted">
              {{ job.source }} · {{ new Date(job.createdAt).toLocaleString() }}
            </small>
          </div>
          <client-badge :tone="job.status">
            {{ trans(`client.jobs.status.${job.status}`) }}
          </client-badge>
        </article>
      </template>
      <client-hint v-else empty>{{ jobsEmptyLabel }}</client-hint>
    </section>
    <aside
      class="min-w-0 border-l border-edge py-4.5 pl-5 [@media(max-width:800px)]:border-t [@media(max-width:800px)]:border-l-0 [@media(max-width:800px)]:pl-0"
    >
      <div class="flex min-h-11.5 items-start justify-between gap-3">
        <div>
          <h2 class="m-0 text-[14px] font-[650]">
            {{ trans('client.overview.workspaceStatus') }}
          </h2>
          <p class="mt-1 mb-0 text-[12px] text-ink-muted">
            {{ trans('client.overview.workspaceStatusDescription') }}
          </p>
        </div>
      </div>
      <button
        v-for="metric in metrics"
        :key="metric.label"
        class="grid min-h-[50px] w-full grid-cols-[28px_minmax(0,1fr)_auto_16px] items-center gap-2.5 border-0 border-b border-edge bg-transparent py-[7px] text-left text-ink last:border-b-0 hover:text-accent"
        type="button"
        @click="navigate(metric.action)"
      >
        <span
          class="grid size-7 flex-none place-items-center rounded-[5px] bg-panel-2 text-ink-muted"
        >
          <client-icon class="size-[15px]" :name="metric.iconName" />
        </span>
        <span class="grid min-w-0 gap-0.5">
          <span>{{ metric.label }}</span>
          <small class="truncate text-ink-muted" :title="metric.detail">
            {{ metric.detail }}
          </small>
        </span>
        <strong>{{ metric.value }}</strong>
        <client-icon class="size-3.5 text-ink-muted" name="chevron" />
      </button>
    </aside>
  </div>
</template>
