<script setup lang="ts">
import { computed } from 'vue'

import type { DesktopJob } from '@/shared/contracts'

import { trans } from '@/renderer/locales/runtime'
import {
  ClientBadge,
  ClientButton,
  ClientCard,
  ClientHeading,
  ClientHint,
} from '@/renderer/ui'

import type { useDesktopWorkspace } from '../../composables/use-desktop-workspace'

import { jobCategory, jobState, jobStatusTheme } from '../../job-console'
import { jobSourceLabel, jobTitle } from './jobs-panel/job-labels'

const props = defineProps<{
  workspace: ReturnType<typeof useDesktopWorkspace>
}>()
const {
  dispatchMenuAction,
  info,
  jobs,
  jobsStatus,
  pairingApproval,
  printers,
  printersStatus,
  requestedJobId,
  run,
  serviceStatus,
} = props.workspace
const activeJobs = computed(() =>
  jobs.value.filter((job) => jobCategory(job) === 'active'),
)
const attentionJobs = computed(() =>
  jobs.value.filter((job) => jobCategory(job) === 'issues'),
)
const recentJobs = computed(() =>
  [...jobs.value].sort((a, b) => b.createdAt - a.createdAt).slice(0, 5),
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
    webValue = trans('client.overview.webSummary', {
      online: String(info.value.connections),
      paired: String(info.value.trusts.length),
    })
    webDetail = trans(
      pairingApproval.value
        ? 'client.connection.pending'
        : 'client.connection.separateStates',
    )
  } else if (serviceStatus.value === 'unavailable') {
    webDetail = trans('client.overview.checkService')
  }
  let printerValue = '—'
  let printerDetail = trans('client.overview.printersLoading')
  if (printersStatus.value === 'ready') {
    printerValue = String(printers.value.length)
    printerDetail = !printers.value.length
      ? trans('client.devices.empty')
      : defaultPrinter.value?.displayName ||
        defaultPrinter.value?.name ||
        trans('client.overview.noDefaultPrinter')
  } else if (printersStatus.value === 'unavailable') {
    printerDetail = trans('client.overview.printersUnavailable')
  }
  return [
    {
      action: 'connection' as const,
      detail: serviceDetail,
      label: trans('client.overview.service'),
      tone: serviceStatus.value === 'running' ? 'success' : 'warning',
      value: serviceLabel,
    },
    {
      action: 'connection' as const,
      detail: webDetail,
      label: trans('client.connection.title'),
      tone: pairingApproval.value ? 'warning' : 'neutral',
      value: webValue,
    },
    {
      action: 'printers' as const,
      detail: printerDetail,
      label: trans('client.overview.printers'),
      tone:
        printersStatus.value === 'unavailable' ||
        (printersStatus.value === 'ready' && !printers.value.length)
          ? 'warning'
          : 'neutral',
      value: printerValue,
    },
    {
      action: 'jobs' as const,
      detail: jobsDetail.value,
      label: trans('client.overview.activeJobs'),
      tone:
        jobsStatus.value === 'unavailable' ||
        (jobsStatus.value === 'ready' && attentionJobs.value.length)
          ? 'warning'
          : 'neutral',
      value:
        jobsStatus.value === 'ready' ? String(activeJobs.value.length) : '—',
    },
  ]
})

/** 打开对应的管理或恢复入口。 */
function navigate(
  action:
    | 'configuration'
    | 'connection'
    | 'job-issues'
    | 'jobs'
    | 'logs'
    | 'printers'
    | 'reconnect',
): void {
  void run(() => dispatchMenuAction(action))
}
/** 打开所选任务的详情。 */
function openJob(job: DesktopJob): void {
  void run(async () => {
    await dispatchMenuAction('jobs')
    requestedJobId.value = job.id
  })
}
</script>

<template>
  <client-card class="grid gap-3 border-b border-edge pb-5">
    <client-heading :title="metrics[0]?.label ?? ''">
      <client-badge
        :tone="
          serviceStatus === 'running'
            ? 'success'
            : serviceStatus === 'unavailable'
              ? 'warning'
              : ''
        "
      >
        {{ metrics[0]?.value }}
      </client-badge>
    </client-heading>
    <t-alert
      v-if="serviceStatus === 'unavailable'"
      theme="error"
      :message="metrics[0]?.detail"
    />
    <p v-else class="m-0 [overflow-wrap:anywhere]">{{ metrics[0]?.detail }}</p>
    <div class="flex flex-wrap gap-2">
      <client-button
        :label="trans('client.configuration.connectionTitle')"
        @click="navigate('configuration')"
      />
      <client-button
        v-if="serviceStatus === 'unavailable'"
        :label="trans('client.menu.reconnect')"
        @click="navigate('reconnect')"
      />
      <client-button
        v-if="serviceStatus === 'unavailable'"
        :label="trans('client.logs.title')"
        @click="navigate('logs')"
      />
    </div>
  </client-card>
  <div class="grid gap-4 border-b border-edge py-4 min-[900px]:grid-cols-3">
    <client-card
      v-for="metric in metrics.slice(1)"
      :key="metric.label"
      class="grid min-w-0 content-start gap-2"
    >
      <client-heading :title="metric.label" />
      <strong class="text-lg tabular-nums">{{ metric.value }}</strong>
      <t-alert
        v-if="metric.tone === 'warning'"
        theme="warning"
        :message="metric.detail"
      />
      <client-hint v-else>{{ metric.detail }}</client-hint>
      <div>
        <client-button
          :label="
            trans(
              metric.action === 'jobs' &&
                jobsStatus === 'ready' &&
                attentionJobs.length
                ? 'client.overview.viewIssues'
                : `client.overview.links.${metric.action}`,
            )
          "
          @click="
            navigate(
              metric.action === 'jobs' &&
                jobsStatus === 'ready' &&
                attentionJobs.length
                ? 'job-issues'
                : metric.action,
            )
          "
        />
      </div>
    </client-card>
  </div>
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
        v-for="job in recentJobs"
        :key="job.id"
        class="flex flex-wrap items-center gap-3 border-b border-edge py-3.5 last:border-b-0 last:pb-0"
      >
        <div class="grid min-w-0 flex-1 gap-1 [overflow-wrap:anywhere]">
          <strong>{{ jobTitle(job) }}</strong>
          <small class="text-ink-muted">
            {{ jobSourceLabel(job.source, info?.trusts) }} ·
            {{ job.printerName }} ·
            {{ new Date(job.createdAt).toLocaleString() }}
          </small>
        </div>
        <t-tag :theme="jobStatusTheme(job)" variant="light">
          {{ trans(`client.jobs.status.${jobState(job)}`) }}
        </t-tag>
        <client-button
          :label="trans('client.jobs.details')"
          @click="openJob(job)"
        />
      </article>
    </template>
    <client-hint v-else empty>{{ jobsEmptyLabel }}</client-hint>
  </section>
</template>
