<script setup lang="ts">
import { computed } from 'vue'

import type { useDesktopWorkspace } from '../use-desktop-workspace'

import { trans } from '../../locales/runtime'
import { ClientBadge, ClientButton, ClientCard } from '../../ui'

type JobView = 'history' | 'jobs' | 'queue'
const props = defineProps<{
  mode: JobView
  workspace: ReturnType<typeof useDesktopWorkspace>
}>()
const { dispatchMenuAction, jobs, jobsStatus, refresh, removeJob, run } =
  props.workspace
const views: JobView[] = ['jobs', 'queue', 'history']
const terminalStatuses = ['canceled', 'failed', 'submitted', 'unknown']
const visible = computed(() =>
  jobs.value.filter((job) => {
    const terminal = terminalStatuses.includes(job.status)
    if (props.mode === 'queue') {
      return !terminal
    }
    return props.mode !== 'history' || terminal
  }),
)
</script>

<template>
  <ClientCard class="client__card--list">
    <div class="client__list-toolbar">
      <div
        :aria-label="trans('client.jobs.filters')"
        class="client__tabs"
        role="group"
      >
        <button
          v-for="view in views"
          :key="view"
          :aria-pressed="mode === view"
          :class="['client__tab', { 'is-active': mode === view }]"
          type="button"
          @click="run(() => dispatchMenuAction(view))"
        >
          {{ trans(`client.jobs.views.${view}`) }}
        </button>
      </div>
      <ClientButton
        :label="trans('client.jobs.refresh')"
        @click="run(refresh)"
      />
    </div>
    <p v-if="jobsStatus === 'loading'" class="client__empty">
      {{ trans('client.overview.jobsLoading') }}
    </p>
    <p v-else-if="jobsStatus === 'unavailable'" class="client__empty">
      {{ trans('client.overview.jobsUnavailable') }}
    </p>
    <p v-else-if="!visible.length" class="client__empty">
      {{ trans('client.jobs.empty') }}
    </p>
    <article v-for="job in visible" v-else :key="job.id" class="client__job">
      <div class="client__job-heading">
        <div class="client__job-title">
          <strong>{{ job.printerName }}</strong>
          <small>
            {{ job.source }} · {{ new Date(job.createdAt).toLocaleString() }}
          </small>
        </div>
        <ClientBadge :tone="job.status">
          {{ trans(`client.jobs.status.${job.status}`) }}
        </ClientBadge>
      </div>
      <div class="client__item-main">
        <small>{{ trans('client.jobs.id') }} {{ job.id }}</small>
        <p
          v-for="warning in job.warnings"
          :key="warning"
          class="client__job-warning"
        >
          {{ warning }}
        </p>
        <p v-if="job.error" class="client__job-error">{{ job.error }}</p>
      </div>
      <ClientButton
        v-if="terminalStatuses.includes(job.status)"
        :label="trans('client.jobs.remove')"
        @click="run(() => removeJob(job.id))"
      />
    </article>
    <p class="client__list-note">{{ trans('client.jobs.submittedNote') }}</p>
  </ClientCard>
</template>
