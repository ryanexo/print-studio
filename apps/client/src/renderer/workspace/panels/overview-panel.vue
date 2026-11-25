<script setup lang="ts">
import { computed } from 'vue'

import type { useDesktopWorkspace } from '../use-desktop-workspace'

import { trans } from '../../locales/runtime'
import {
  ClientBadge,
  ClientButton,
  ClientCard,
  ClientHeading,
  ClientHint,
} from '../../ui'
import ClientIcon from '../../ui/client-icon.vue'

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
  <section class="client__welcome">
    <div class="client__welcome-copy">
      <span class="client__eyebrow">
        {{ trans('client.overview.eyebrow') }}
      </span>
      <h2>{{ trans('client.overview.title') }}</h2>
      <p>{{ trans('client.overview.description') }}</p>
    </div>
    <div class="client__welcome-actions">
      <ClientButton
        :label="trans('client.overview.connectWeb')"
        primary
        @click="navigate('connection')"
      />
    </div>
  </section>
  <section class="client__metric-grid">
    <button
      v-for="metric in metrics"
      :key="metric.label"
      :class="['client__metric', `client__metric--${metric.tone}`]"
      type="button"
      @click="navigate(metric.action)"
    >
      <span class="client__metric-top">
        <span class="client__metric-label">{{ metric.label }}</span>
        <span class="client__metric-icon">
          <ClientIcon :name="metric.iconName" />
        </span>
      </span>
      <strong class="client__metric-value">{{ metric.value }}</strong>
      <span class="client__metric-detail">{{ metric.detail }}</span>
    </button>
  </section>
  <ClientCard class="client__recent-jobs">
    <ClientHeading
      :description="trans('client.overview.recentJobsDescription')"
      :title="trans('client.overview.recentJobs')"
    >
      <ClientButton
        :label="trans('client.overview.viewJobs')"
        text
        @click="navigate('jobs')"
      />
    </ClientHeading>
    <template v-if="jobsStatus === 'ready' && jobs.length">
      <article
        v-for="job in jobs.slice(0, 4)"
        :key="job.id"
        class="client__activity-item"
      >
        <div class="client__item-main">
          <strong>{{ job.printerName }}</strong>
          <small>
            {{ job.source }} · {{ new Date(job.createdAt).toLocaleString() }}
          </small>
        </div>
        <ClientBadge :tone="job.status">
          {{ trans(`client.jobs.status.${job.status}`) }}
        </ClientBadge>
      </article>
    </template>
    <ClientHint v-else empty>
      {{ jobsEmptyLabel }}
    </ClientHint>
  </ClientCard>
</template>
