<script setup lang="ts">
import { CloseIcon } from 'tdesign-icons-vue-next'
import { computed } from 'vue'

import { useEditorContext } from '@/designer/context/editor-context'
import { trans } from '@/locales/runtime'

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
      class="designer-feedback fixed inset-0 flex items-start justify-center box-border overflow-hidden pointer-events-none px-4 py-6"
      :style="{ zIndex }"
    >
      <transition-group
        name="designer-feedback"
        tag="div"
        class="designer-feedback__list flex flex-col items-center gap-2 box-border w-full max-w-110 max-h-full overflow-y-auto p-2 pointer-events-auto"
      >
        <div
          v-for="item in store.ui.toasts"
          :key="item.id"
          class="designer-feedback__item shrink-0 max-w-full"
          :class="`designer-feedback__item--${item.kind}`"
          @mouseenter="store.ui.pauseToast(item.id)"
          @mouseleave="resumeToast(item.id, $event)"
          @focusin="store.ui.pauseToast(item.id)"
          @focusout="resumeToast(item.id, $event)"
        >
          <t-notification
            v-if="item.kind === 'error'"
            class="designer-feedback__notification"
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
                class="designer-feedback__close inline-flex items-center justify-center border-0 rounded-[var(--td-radius-default)] bg-transparent text-ink-dim cursor-pointer w-5.5 h-5.5 p-0 focus-visible:[outline:1px_solid_var(--color-accent)] hover:bg-panel-3 hover:text-ink"
                :aria-label="trans('components.baseDialog.closeLabel')"
              >
                <close-icon />
              </button>
            </template>
          </t-notification>
          <t-message
            v-else
            class="designer-feedback__message"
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
                class="designer-feedback__close inline-flex items-center justify-center border-0 rounded-[var(--td-radius-default)] bg-transparent text-ink-dim cursor-pointer w-5.5 h-5.5 p-0 focus-visible:[outline:1px_solid_var(--color-accent)] hover:bg-panel-3 hover:text-ink"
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
.designer-feedback {
  --td-bg-color-container: var(--color-panel-2);
  --td-font-title-medium: 600 13px / 20px var(--td-font-family);
  --td-error-color-6: var(--color-danger);
}

.designer-feedback__item {
  --feedback-color: var(--td-brand-color);
}

.designer-feedback__item--success {
  --feedback-color: var(--td-success-color);
}

.designer-feedback__item--error {
  width: 100%;
  --feedback-color: var(--td-error-color);
}

.designer-feedback__message,
.designer-feedback__notification {
  width: 100%;
  max-width: 100%;
  border: 1px solid var(--color-edge-2);
  border-left: 3px solid var(--feedback-color);
  border-radius: var(--td-radius-default);
  box-shadow: 0 2px 8px -2px rgb(0 0 0 / 24%);
  overflow-wrap: anywhere;
  user-select: text;
}

.designer-feedback__message {
  padding: 12px 14px;
}

.designer-feedback__notification {
  padding: 14px;
}

.designer-feedback__notification :deep(.t-notification__main) {
  min-width: 0;
}

.designer-feedback__notification :deep(.t-notification__content) {
  display: block;
  max-height: none;
  overflow: visible;
  -webkit-line-clamp: unset;
  white-space: pre-wrap;
}

.designer-feedback-enter-active,
.designer-feedback-leave-active {
  transition:
    opacity 160ms ease,
    transform 160ms ease;
}

.designer-feedback-enter-from,
.designer-feedback-leave-to {
  opacity: 0;
  transform: translateY(-8px);
}

@media (prefers-reduced-motion: reduce) {
  .designer-feedback-enter-active,
  .designer-feedback-leave-active {
    transition: none;
  }
}
</style>
