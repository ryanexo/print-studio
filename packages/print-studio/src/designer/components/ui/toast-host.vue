<script setup lang="ts">
import { CloseIcon } from 'tdesign-icons-vue-next'
import { computed } from 'vue'

import { useClassPrefix } from '@/composables/use-class-prefix'
import { useEditorContext } from '@/designer/context/editor-context'
import { trans } from '@/locales/runtime'

const bem = useClassPrefix()

const ctx = useEditorContext()
const store = ctx.store()
const zIndex = computed(() => ctx.zIndex.currentZIndex + 1)

function resumeToast(id: number, event: Event): void {
  const target = event.currentTarget
  if (
    target instanceof HTMLElement &&
    target.matches(':hover, :focus-within')
  ) {
    return
  }

  store.ui.resumeToast(id)
}
</script>

<template>
  <teleport to="body">
    <div
      v-show="store.ui.toasts.length > 0"
      class="fixed inset-0 flex items-start justify-center box-border overflow-hidden pointer-events-none px-4 py-6"
      :class="bem('designer-feedback')"
      :style="{ zIndex }"
    >
      <transition-group
        :name="bem('designer-feedback')"
        tag="div"
        class="flex flex-col items-center gap-2 box-border w-full max-w-110 max-h-full overflow-y-auto p-2 pointer-events-auto"
        :class="bem('designer-feedback__list')"
      >
        <div
          v-for="item in store.ui.toasts"
          :key="item.id"
          class="shrink-0 max-w-full"
          :class="[
            bem('designer-feedback__item'),
            bem(`designer-feedback__item--${item.kind}`),
          ]"
          @mouseenter="store.ui.pauseToast(item.id)"
          @mouseleave="resumeToast(item.id, $event)"
          @focusin="store.ui.pauseToast(item.id)"
          @focusout="resumeToast(item.id, $event)"
        >
          <t-notification
            v-if="item.kind === 'error'"
            :class="bem('designer-feedback__notification')"
            theme="error"
            :title="trans('designer.toastHost.errorTitle')"
            :content="item.text"
            :duration="0"
            role="alert"
            @close-btn-click="store.ui.dismissToast(item.id)"
          >
            <template #close-btn>
              <button
                type="button"
                class="inline-flex items-center justify-center border-0 rounded-[var(--td-radius-default)] bg-transparent text-ink-dim cursor-pointer w-5.5 h-5.5 p-0 focus-visible:[outline:1px_solid_var(--color-accent)] hover:bg-panel-3 hover:text-ink"
                :class="bem('designer-feedback__close')"
                :aria-label="trans('components.baseDialog.closeLabel')"
              >
                <close-icon />
              </button>
            </template>
          </t-notification>
          <t-message
            v-else
            :class="bem('designer-feedback__message')"
            :theme="item.kind"
            :content="item.text"
            :duration="0"
            close-btn
            role="status"
            @close-btn-click="store.ui.dismissToast(item.id)"
          >
            <template #close-btn>
              <button
                type="button"
                class="inline-flex items-center justify-center border-0 rounded-[var(--td-radius-default)] bg-transparent text-ink-dim cursor-pointer w-5.5 h-5.5 p-0 focus-visible:[outline:1px_solid_var(--color-accent)] hover:bg-panel-3 hover:text-ink"
                :class="bem('designer-feedback__close')"
                :aria-label="trans('components.baseDialog.closeLabel')"
              >
                <close-icon />
              </button>
            </template>
          </t-message>
        </div>
      </transition-group>
    </div>
  </teleport>
</template>

<style scoped>
.ps-designer-feedback {
  --td-bg-color-container: var(--color-panel-2);
  --td-font-title-medium: 600 13px / 20px var(--td-font-family);
}

.ps-designer-feedback__item {
  --feedback-color: var(--td-brand-color);
}

.ps-designer-feedback__item--success {
  --feedback-color: var(--td-success-color);
}

.ps-designer-feedback__item--error {
  width: 100%;
  --feedback-color: var(--td-error-color);
}

.ps-designer-feedback__message,
.ps-designer-feedback__notification {
  width: 100%;
  max-width: 100%;
  border: 1px solid var(--color-edge-2);
  border-left: 3px solid var(--feedback-color);
  border-radius: var(--td-radius-default);
  box-shadow: 0 2px 8px -2px var(--color-shadow);
  overflow-wrap: anywhere;
  user-select: text;
}

.ps-designer-feedback__message {
  padding: 12px 14px;
}

.ps-designer-feedback__notification {
  padding: 14px;
}

.ps-designer-feedback__notification :deep(.t-notification__main) {
  min-width: 0;
}

.ps-designer-feedback__notification :deep(.t-notification__content) {
  display: block;
  max-height: none;
  overflow: visible;
  -webkit-line-clamp: unset;
  white-space: pre-wrap;
}

.ps-designer-feedback-enter-active,
.ps-designer-feedback-leave-active {
  transition:
    opacity 160ms ease,
    transform 160ms ease;
}

.ps-designer-feedback-enter-from,
.ps-designer-feedback-leave-to {
  opacity: 0;
  transform: translateY(-8px);
}

@media (prefers-reduced-motion: reduce) {
  .ps-designer-feedback-enter-active,
  .ps-designer-feedback-leave-active {
    transition: none;
  }
}
</style>
