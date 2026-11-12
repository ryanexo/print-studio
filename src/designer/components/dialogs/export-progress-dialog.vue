<script setup lang="ts">
import { computed } from 'vue'

import { BaseDialog } from '@/components/base-dialog'
import { useEditorContext } from '@/designer/context/editor-context'
import { trans } from '@/locales/runtime'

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
    <div class="export-progress-dialog">
      <div
        class="export-progress-dialog__status"
        role="status"
        aria-live="polite"
      >
        {{ stage }}
      </div>
      <t-progress
        v-if="completed || progress.stage === 'render'"
        :percentage="percentage"
        :label="completed"
      />
      <t-loading v-else :loading="!store.rendering.paused" size="small" />
      <div v-if="detail" class="export-progress-dialog__detail">
        {{ detail }}
      </div>
      <p class="export-progress-dialog__hint">
        {{ trans('designer.exportProgressDialog.hint') }}
      </p>
      <div class="export-progress-dialog__actions">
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
    class="export-progress-dialog__minimized"
    :aria-label="title"
  >
    <button
      type="button"
      class="export-progress-dialog__restore"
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
.export-progress-dialog {
  display: grid;
  gap: 16px;
}
.export-progress-dialog__detail,
.export-progress-dialog__hint {
  color: var(--color-ink-dim);
  font-size: 13px;
}
.export-progress-dialog__hint {
  margin: 0;
}
.export-progress-dialog__actions {
  display: flex;
  gap: 8px;
  justify-content: flex-end;
}
.export-progress-dialog__minimized {
  position: fixed;
  right: 20px;
  bottom: 48px;
  z-index: var(--z-index-context-menu, 2000);
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px;
  border: 1px solid var(--color-edge);
  border-radius: 8px;
  background: var(--color-panel);
  color: var(--color-ink);
  box-shadow: 0 6px 24px rgb(0 0 0 / 25%);
}
.export-progress-dialog__restore {
  display: grid;
  gap: 4px;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
}
.export-progress-dialog__restore span {
  font-size: 12px;
  color: var(--color-ink-dim);
}
</style>
