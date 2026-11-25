<script setup lang="ts">
import { computed } from 'vue'

import { trans } from '@/renderer/locales/runtime'
import { ClientBadge, ClientButton, ClientCard } from '@/renderer/ui'

import type { useDesktopWorkspace } from '../../composables/use-desktop-workspace'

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
  <ClientCard class="p-0">
    <div
      class="flex min-h-14.5 items-center justify-between gap-3 border-b border-edge"
    >
      <div
        :aria-label="trans('client.jobs.filters')"
        class="flex self-stretch gap-5"
        role="group"
      >
        <button
          v-for="view in views"
          :key="view"
          :aria-pressed="mode === view"
          class="border-0 border-b-2 border-transparent bg-transparent px-0.5 text-ink-dim hover:text-accent aria-pressed:border-accent aria-pressed:font-semibold aria-pressed:text-accent"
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
    <p
      v-if="jobsStatus === 'loading'"
      class="m-0 px-3 py-8 text-center text-ink-muted"
    >
      {{ trans('client.overview.jobsLoading') }}
    </p>
    <p
      v-else-if="jobsStatus === 'unavailable'"
      class="m-0 px-3 py-8 text-center text-ink-muted"
    >
      {{ trans('client.overview.jobsUnavailable') }}
    </p>
    <p
      v-else-if="!visible.length"
      class="m-0 px-3 py-8 text-center text-ink-muted"
    >
      {{ trans('client.jobs.empty') }}
    </p>
    <div v-else>
      <article
        v-for="job in visible"
        :key="job.id"
        :data-search-value="job.id"
        class="client__job m-0 grid min-h-[68px] grid-cols-[minmax(180px,1fr)_minmax(130px,0.6fr)_auto_88px] items-center gap-3 border-b border-edge py-2.5 [overflow-wrap:anywhere] last:border-b-0 focus:outline focus:outline-1 focus:outline-focus-border focus:-outline-offset-1"
        data-search-kind="job"
        tabindex="-1"
      >
        <div class="grid min-w-0 gap-0.75">
          <strong>{{ job.printerName }}</strong>
          <small class="text-ink-muted [overflow-wrap:anywhere]">
            {{ trans('client.jobs.id') }} {{ job.id }}
          </small>
        </div>
        <div class="grid gap-0.75">
          <span>{{ job.source }}</span>
          <small class="text-ink-muted">
            {{ new Date(job.createdAt).toLocaleString() }}
          </small>
        </div>
        <ClientBadge :tone="job.status">
          {{ trans(`client.jobs.status.${job.status}`) }}
        </ClientBadge>
        <div class="flex justify-end">
          <ClientButton
            v-if="terminalStatuses.includes(job.status)"
            :label="trans('client.jobs.remove')"
            text
            @click="run(() => removeJob(job.id))"
          />
        </div>
        <div v-if="job.warnings.length || job.error" class="col-span-full">
          <p
            v-for="warning in job.warnings"
            :key="warning"
            class="mt-1 mb-0 text-warning"
          >
            {{ warning }}
          </p>
          <p v-if="job.error" class="mt-1 mb-0 text-danger">{{ job.error }}</p>
        </div>
      </article>
    </div>
    <p class="m-0 border-t border-edge py-3 text-[11px] text-ink-muted">
      {{ trans('client.jobs.submittedNote') }}
    </p>
  </ClientCard>
</template>
