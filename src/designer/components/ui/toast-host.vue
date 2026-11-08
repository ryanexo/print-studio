<script setup lang="ts">
import { CloseIcon } from 'tdesign-icons-vue-next'
import { computed, inject } from 'vue'

import { PopupContainerKey } from '@/components/popup-layer/container'
import { useEditorContext } from '@/designer/context/editor-context'
import { trans } from '@/locales/runtime'

const ctx = useEditorContext()
const store = ctx.store()
const zIndex = computed(() => ctx.zIndex.currentZIndex + 1)
const popupContainer = inject(PopupContainerKey, undefined)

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
  <teleport :to="popupContainer?.() ?? 'body'">
    <div
      v-show="store.ui.toasts.length > 0"
      class="designer-feedback"
      :style="{ zIndex }"
    >
      <transition-group
        name="designer-feedback"
        tag="div"
        class="designer-feedback__list"
      >
        <div
          v-for="item in store.ui.toasts"
          :key="item.id"
          class="designer-feedback__item"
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
                class="designer-feedback__close"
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
                class="designer-feedback__close"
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
  position: absolute;
  inset: 0;
  display: flex;
  justify-content: center;
  align-items: flex-start;
  box-sizing: border-box;
  padding: 24px 16px;
  overflow: hidden;
  pointer-events: none;
  --td-bg-color-container: var(--color-panel-2);
  --td-font-title-medium: 600 13px / 20px var(--td-font-family);
  --td-error-color-6: var(--color-danger);
}

.designer-feedback__list {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  box-sizing: border-box;
  width: min(440px, 100%);
  max-height: 100%;
  overflow-y: auto;
  padding: 12px;
  pointer-events: auto;
}

.designer-feedback__item {
  flex-shrink: 0;
  max-width: 100%;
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

.designer-feedback__close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  padding: 0;
  border: 0;
  border-radius: var(--td-radius-default);
  background: transparent;
  color: var(--color-ink-dim);
  cursor: pointer;
}

.designer-feedback__close:hover {
  background: var(--color-panel-3);
  color: var(--color-ink);
}

.designer-feedback__close:focus-visible {
  outline: 1px solid var(--color-accent);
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
