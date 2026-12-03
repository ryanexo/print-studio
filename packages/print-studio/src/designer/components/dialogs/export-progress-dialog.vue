<script setup lang="ts">
import { computed } from 'vue'

import { BaseDialog } from '../../../components/base-dialog'
import { useClassPrefix } from '../../../composables/use-class-prefix'
import { trans } from '../../../locales/runtime'
import { useEditorContext } from '../../context/editor-context'

const bem = useClassPrefix()
const ctx = useEditorContext()
const store = ctx.store()
const title = computed(() =>
  trans('designer.exportProgressDialog.exportTitle', {
    format: store.ui.exportDialog?.format.toUpperCase() ?? '',
  }),
)
const progress = computed(() => store.rendering.progress)
const completed = computed(() => store.ui.exportDialog?.completed ?? false)
const percentage = computed(() => {
  if (completed.value) {
    return 100
  }
  if (progress.value.stage !== 'render' || progress.value.total <= 0) {
    return 0
  }
  return Math.min(
    100,
    Math.round((progress.value.completed / progress.value.total) * 100),
  )
})
const stage = computed(() => {
  if (completed.value) {
    return trans('designer.exportProgressDialog.completed')
  }
  if (store.rendering.paused) {
    return trans('designer.exportProgressDialog.paused')
  }
  return trans('designer.exportProgressDialog.' + progress.value.stage)
})
const detail = computed(() => {
  if (!completed.value && progress.value.stage === 'render') {
    return trans('designer.exportProgressDialog.pageProgress', progress.value)
  }
  return ''
})

function minimize(): void {
  store.ui.minimizeExportDialog(true)
}

function restore(): void {
  store.ui.minimizeExportDialog(false)
}

function pauseOrResume(): void {
  const command = store.rendering.paused ? 'export.resume' : 'export.pause'
  void ctx.commands.dispatch(command)
}

function cancel(): void {
  void ctx.commands.dispatch('export.cancel')
}
</script>

<template>
  <base-dialog
    :visible="
      Boolean(store.ui.exportDialog && !store.ui.exportDialog.minimized)
    "
    :title="title"
    :width="460"
    :footer="false"
    :closable="false"
    :close-on-esc-keydown="false"
    :close-on-overlay-click="false"
  >
    <template #header-actions>
      <t-button variant="text" size="small" @click="minimize">
        {{ trans('designer.exportProgressDialog.minimize') }}
      </t-button>
    </template>
    <div class="grid gap-2" :class="bem('export-progress-dialog')">
      <div
        class="flex items-center gap-2"
        :class="bem('export-progress-dialog__status')"
        role="status"
        aria-live="polite"
      >
        <t-loading
          v-if="
            !completed && progress.stage !== 'render' && !store.rendering.paused
          "
          size="small"
        />
        <span>{{ stage }}</span>
      </div>
      <t-progress
        v-if="completed || progress.stage === 'render'"
        :percentage="percentage"
        :label="completed"
      />
      <div
        v-if="detail"
        data-component="export-progress-dialog__detail"
        class="text-ink-dim"
        :class="bem('export-progress-dialog__detail')"
      >
        {{ detail }}
      </div>
      <p
        data-component="export-progress-dialog__hint"
        class="text-ink-dim m-0"
        :class="bem('export-progress-dialog__hint')"
      >
        {{ trans('designer.exportProgressDialog.hint') }}
      </p>
      <div
        class="flex gap-2 justify-end"
        :class="bem('export-progress-dialog__actions')"
      >
        <t-button
          theme="default"
          variant="outline"
          :disabled="!store.rendering.active || !store.rendering.pausable"
          @click="pauseOrResume"
        >
          {{
            store.rendering.paused
              ? trans('designer.exportProgressDialog.resume')
              : trans('designer.exportProgressDialog.pause')
          }}
        </t-button>
        <t-button
          theme="danger"
          variant="outline"
          :disabled="!store.rendering.active"
          @click="cancel"
        >
          {{ trans('designer.exportProgressDialog.cancel') }}
        </t-button>
      </div>
    </div>
  </base-dialog>
  <aside
    v-if="store.ui.exportDialog?.minimized"
    class="fixed right-5 bottom-12 flex items-center gap-3 p-3.5 border border-edge bg-panel text-ink rounded-lg [z-index:var(--z-index-context-menu,_2000)] [box-shadow:0_6px_24px_var(--color-shadow)]"
    :class="bem('export-progress-dialog__minimized')"
    :aria-label="title"
  >
    <button
      data-component="export-progress-dialog__restore"
      type="button"
      class="grid gap-2 border-0 bg-transparent text-left cursor-pointer p-0 [color:inherit]"
      :class="bem('export-progress-dialog__restore')"
      :title="trans('designer.exportProgressDialog.expand')"
      @click="restore"
    >
      <strong>{{ title }}</strong>
      <span>
        {{ stage }} {{ detail }}
        <template v-if="completed">{{ percentage }}%</template>
      </span>
      <span>{{ trans('designer.exportProgressDialog.expand') }}</span>
    </button>
    <t-button
      size="small"
      variant="outline"
      :disabled="!store.rendering.active || !store.rendering.pausable"
      @click="pauseOrResume"
    >
      {{
        store.rendering.paused
          ? trans('designer.exportProgressDialog.resume')
          : trans('designer.exportProgressDialog.pause')
      }}
    </t-button>
    <t-button
      size="small"
      theme="danger"
      variant="outline"
      :disabled="!store.rendering.active"
      @click="cancel"
    >
      {{ trans('designer.exportProgressDialog.cancel') }}
    </t-button>
  </aside>
</template>

<style scoped>
[data-component='export-progress-dialog__detail'],
[data-component='export-progress-dialog__hint'] {
  font-size: 13px;
}

[data-component='export-progress-dialog__restore'] span {
  font-size: 12px;
  color: var(--color-ink-dim);
}
</style>
