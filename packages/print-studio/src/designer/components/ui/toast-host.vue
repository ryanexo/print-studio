<script setup lang="ts">
import {
  CheckCircleIcon,
  CloseIcon,
  InfoCircleIcon,
} from 'tdesign-icons-vue-next'
import { computed, inject } from 'vue'

import { PopupContainerKey } from '../../../components/popup-layer/container'
import { useClassPrefix } from '../../../composables/use-class-prefix'
import { trans } from '../../../locales/runtime'
import { useEditorContext } from '../../context/editor-context'

const bem = useClassPrefix()
const popupContainer = inject(PopupContainerKey, undefined)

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
  <teleport :to="popupContainer?.() ?? 'body'">
    <div
      v-show="store.ui.toasts.length > 0"
      data-component="designer-feedback"
      class="fixed inset-0 flex items-start justify-center box-border overflow-hidden pointer-events-none px-4 py-6"
      :class="bem('designer-feedback')"
      :style="{ zIndex }"
    >
      <transition-group
        name="designer-feedback"
        tag="div"
        class="flex flex-col items-center gap-2 box-border w-full max-w-110 max-h-full overflow-y-auto p-2 pointer-events-auto"
        :class="bem('designer-feedback__list')"
      >
        <div
          v-for="item in store.ui.toasts"
          :key="item.id"
          data-component="designer-feedback__item"
          :data-kind="item.kind"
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
            data-component="designer-feedback__notification"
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
            data-component="designer-feedback__message"
            :class="bem('designer-feedback__message')"
            :theme="item.kind"
            :content="item.text"
            :duration="0"
            close-btn
            role="status"
            @close-btn-click="store.ui.dismissToast(item.id)"
          >
            <template #icon>
              <component
                :is="item.kind === 'success' ? CheckCircleIcon : InfoCircleIcon"
                data-part="message-icon"
                aria-hidden="true"
              />
            </template>
            <template #close-btn>
              <button
                type="button"
                class="inline-flex size-6 items-center justify-center rounded-full border-0 bg-transparent p-0 text-current focus-visible:[outline:1px_solid_currentColor] hover:bg-surface-hover hover:text-ink"
                :class="bem('designer-feedback__close')"
                :aria-label="trans('components.baseDialog.closeLabel')"
              >
                <close-icon aria-hidden="true" />
              </button>
            </template>
          </t-message>
        </div>
      </transition-group>
    </div>
  </teleport>
</template>

<style scoped>
[data-component='designer-feedback'] {
  --td-bg-color-container: var(--color-panel-2);
  --td-font-title-medium: 600 13px / 20px var(--td-font-family);
}

[data-component='designer-feedback__item'][data-kind='error'] {
  width: 100%;
}

[data-component='designer-feedback__message'],
[data-component='designer-feedback__notification'] {
  width: 100%;
  max-width: 100%;
  overflow-wrap: anywhere;
  user-select: text;
}

[data-component='designer-feedback__message'] {
  --td-bg-color-container: var(--color-floating-panel);
  --td-comp-margin-s: 8px;
  --td-comp-margin-xxl: 4px;
  --td-font-size-body-medium: 12px;
  --td-font-body-medium: 500 12px / 18px var(--td-font-family);
  padding: 3px 7px 3px 13px;
  border: 1px solid var(--color-edge);
  border-radius: 16px;
  box-shadow: 0 3px 10px -2px var(--color-shadow);
}

[data-component='designer-feedback__message']
  > :deep([data-part='message-icon']) {
  font-size: 14px;
}

[data-component='designer-feedback__notification'] {
  padding: 14px;
  border: 1px solid var(--color-edge-2);
  border-left: 3px solid var(--td-error-color);
  border-radius: var(--td-radius-default);
  box-shadow: 0 2px 8px -2px var(--color-shadow);
}

[data-component='designer-feedback__notification']
  :deep(.t-notification__main) {
  min-width: 0;
}

[data-component='designer-feedback__notification']
  :deep(.t-notification__content) {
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
