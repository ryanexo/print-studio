<script setup lang="ts">
import type { DialogCloseContext } from 'tdesign-vue-next'

import { CheckIcon, CloseIcon } from 'tdesign-icons-vue-next'
import { computed, h, inject, nextTick, onBeforeUnmount, ref, watch } from 'vue'

import { PopupContainerKey } from '@/components/popup-layer/container'
import { mergeStudioParts } from '@/composables/studio-part-attrs'
import { useClassPrefix } from '@/composables/use-class-prefix'
import { useKeyboardShortcuts } from '@/composables/use-keyboard-shortcuts'
import { useZIndex } from '@/composables/use-z-index'
import { trans } from '@/locales/runtime'

import type { BaseDialogProps } from './types'

defineOptions({ inheritAttrs: false })

const bem = useClassPrefix()
const props = withDefaults(defineProps<BaseDialogProps>(), {
  bodyPadding: true,
  closable: true,
  closeOnEscKeydown: true,
  closeOnOverlayClick: false,
  confirmLoading: false,
  confirmOnEnter: false,
  destroyOnClose: true,
  draggable: true,
  footer: true,
  width: 460,
})
const emit = defineEmits<{
  cancel: [context: { e: MouseEvent }]
  close: [context: DialogCloseContext]
  closed: []
  confirm: [context: { e: KeyboardEvent | MouseEvent }]
  opened: []
  'update:visible': [visible: boolean]
}>()
const contentRef = ref<HTMLElement>()
const popupContainer = inject(PopupContainerKey, undefined)
const dialogVisible = ref(false)
const { isTop, zIndex: overlayZIndex } = useZIndex(
  () => dialogVisible.value,
  () => {
    return { zIndex: props.zIndex }
  },
)
const dialogStyle = computed(() => {
  const height = props.height
  return {
    height: typeof height === 'number' ? `${height}px` : (height ?? 'auto'),
  }
})
const confirmButton = computed(() => {
  return resolveButton(
    props.confirmBtn,
    trans('components.baseDialog.confirmButton'),
    CheckIcon,
    'confirm',
  )
})
const cancelButton = computed(() => {
  return resolveButton(
    props.cancelBtn,
    trans('components.baseDialog.cancelButton'),
    CloseIcon,
    'cancel',
  )
})
let previousFocus: HTMLElement | null = null
useKeyboardShortcuts(
  [
    { preventDefault: false, run: trapFocus, shortcut: ['Tab', 'Shift+Tab'] },
    { run: closeFromKeyboard, shortcut: 'Escape' },
    { preventDefault: false, run: confirmFromKeyboard, shortcut: 'Enter' },
  ],
  {
    enabled: () => dialogVisible.value && isTop.value,
    isolate: true,
    target: getHost,
  },
)

function resolveButton(
  button: BaseDialogProps['confirmBtn'],
  content: string,
  icon: typeof CheckIcon,
  action: 'cancel' | 'confirm',
): BaseDialogProps['confirmBtn'] {
  if (button === null || typeof button === 'function') {
    return button
  }
  if (typeof button === 'object') {
    const result = {
      icon: () => h(icon),
      ...button,
      'data-dialog-action': action,
    }
    return result
  }
  const result = {
    content: button ?? content,
    'data-dialog-action': action,
    icon: () => h(icon),
  }
  return result
}

function getHost(): HTMLElement | null {
  return contentRef.value?.closest<HTMLElement>('[data-dialog-host]') ?? null
}

function getPanel(): HTMLElement | null {
  return contentRef.value?.parentElement?.parentElement ?? null
}

function getFocusable(host: HTMLElement): HTMLElement[] {
  return Array.from(
    host.querySelectorAll<HTMLElement>(
      'button, [href], input, select, textarea, iframe, [tabindex]',
    ),
  ).filter((element) => {
    return (
      element.tabIndex >= 0 &&
      !element.matches(':disabled, [aria-disabled="true"]') &&
      element.getClientRects().length > 0
    )
  })
}

async function focusDialog(): Promise<void> {
  await nextTick()
  const host = getHost()
  if (
    !props.visible ||
    !isTop.value ||
    !host ||
    host.contains(document.activeElement)
  ) {
    return
  }
  const autofocus = host.querySelector<HTMLElement>('[autofocus]')
  const target = autofocus ?? getFocusable(host)[0] ?? host
  target.focus({ preventScroll: true })
}

function restoreFocus(): void {
  const host = getHost()
  if (
    previousFocus?.isConnected &&
    (!host ||
      host.contains(document.activeElement) ||
      document.activeElement === document.body)
  ) {
    previousFocus.focus({ preventScroll: true })
  }
  previousFocus = null
}

function closeFromKeyboard(event: KeyboardEvent): void {
  if (props.closable && props.closeOnEscKeydown) {
    void onClose({ e: event, trigger: 'esc' })
  }
}

function confirmFromKeyboard(event: KeyboardEvent): void {
  if (!props.confirmOnEnter || props.confirmLoading) {
    return
  }
  if (
    event.target instanceof HTMLElement &&
    event.target.closest(
      'textarea, [contenteditable]:not([contenteditable="false"])',
    )
  ) {
    return
  }
  event.preventDefault()
  emit('confirm', { e: event })
}

function trapFocus(event: KeyboardEvent): void {
  const host = getHost()
  if (!host) {
    return
  }
  const focusable = getFocusable(host)
  const first = focusable[0] ?? host
  const last = focusable[focusable.length - 1] ?? host
  if (
    event.shiftKey &&
    (document.activeElement === first || document.activeElement === host)
  ) {
    event.preventDefault()
    last.focus()
  } else if (
    !event.shiftKey &&
    (document.activeElement === last || document.activeElement === host)
  ) {
    event.preventDefault()
    first.focus()
  }
}

function onMousedown(event: MouseEvent): void {
  if (event.target instanceof Node && !getPanel()?.contains(event.target)) {
    event.preventDefault()
  }
}

async function onClose(context: DialogCloseContext): Promise<void> {
  if (!props.closable || (props.beforeClose && !props.beforeClose(context))) {
    return
  }
  dialogVisible.value = false
  await nextTick()
  emit('close', context)
  emit('update:visible', false)
}

function onOpened(): void {
  void focusDialog()
  emit('opened')
}

watch(
  () => {
    return props.visible
  },
  async (visible) => {
    if (visible) {
      previousFocus =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null
      await nextTick()
      dialogVisible.value = props.visible
      await nextTick()
      // destroyOnClose=false 时内容保留，重开不触发 contentRef 变更，需显式恢复焦点
      if (contentRef.value) {
        void focusDialog()
      }
    } else {
      restoreFocus()
      dialogVisible.value = false
    }
  },
  { immediate: true },
)

watch(contentRef, () => {
  const panel = getPanel()
  panel?.setAttribute('data-dialog-panel', '')
  if (panel) {
    panel.setAttribute(
      'data-component',
      mergeStudioParts(panel.getAttribute('data-component'), 'base-dialog'),
    )
  }
  void focusDialog()
})

onBeforeUnmount(restoreFocus)
</script>

<template>
  <t-dialog
    v-bind="$attrs"
    :data-component="
      mergeStudioParts(
        $attrs['data-component'],
        bodyPadding
          ? 'base-dialog-host'
          : 'base-dialog-host base-dialog-host--flush',
      )
    "
    data-dialog-host
    :data-dialog-active="dialogVisible"
    :class="[
      bem('base-dialog-host'),
      { [bem('base-dialog-host--flush')]: !bodyPadding },
    ]"
    :dialog-class-name="bem('base-dialog')"
    :dialog-style="dialogStyle"
    :visible="dialogVisible"
    :lazy="true"
    :width="width"
    :z-index="overlayZIndex"
    :draggable="draggable"
    :destroy-on-close="destroyOnClose"
    :close-on-esc-keydown="false"
    :close-on-overlay-click="closeOnOverlayClick"
    :close-btn="closable"
    :confirm-on-enter="false"
    :confirm-loading="confirmLoading"
    :confirm-btn="confirmButton"
    :cancel-btn="cancelButton"
    :footer="footer"
    :prevent-scroll-through="true"
    :show-overlay="true"
    :show-in-attached-element="!!popupContainer"
    :attach="popupContainer ?? 'body'"
    mode="modal"
    placement="center"
    role="dialog"
    aria-modal="true"
    :aria-label="title"
    tabindex="-1"
    @mousedown="onMousedown"
    @close="onClose"
    @cancel="emit('cancel', $event)"
    @confirm="emit('confirm', $event)"
    @opened="onOpened"
    @closed="emit('closed')"
  >
    <template #header>
      <div
        data-component="base-dialog__heading"
        :class="bem('base-dialog__heading')"
      >
        <slot name="header">{{ title }}</slot>
      </div>
      <div
        v-if="$slots['header-actions']"
        data-component="base-dialog__header-actions"
        :class="bem('base-dialog__header-actions')"
        @mousedown.stop
      >
        <slot name="header-actions" />
      </div>
    </template>
    <template #close-btn>
      <button
        v-if="closable"
        data-component="base-dialog__close"
        type="button"
        :class="bem('base-dialog__close')"
        data-dialog-close
        :aria-label="trans('components.baseDialog.closeLabel')"
        :title="trans('components.baseDialog.closeLabel')"
      >
        <close-icon />
      </button>
    </template>
    <div
      ref="contentRef"
      data-component="base-dialog__content"
      :class="bem('base-dialog__content')"
    >
      <slot />
    </div>
    <template v-if="$slots.footer" #footer>
      <div data-dialog-footer style="display: contents">
        <slot name="footer" />
      </div>
    </template>
  </t-dialog>
</template>

<style>
[data-component~='base-dialog-host'] {
  --td-mask-active: var(--color-mask);
}

[data-component~='base-dialog-host'] .t-dialog__mask {
  min-width: var(--popup-mask-min-width, 0px);
  min-height: var(--popup-mask-min-height, 0px);
}

[data-component~='base-dialog-host'] .t-dialog__position {
  height: 100%;
  min-height: 0;
  padding: 16px;
}

[data-component~='base-dialog-host'] [data-component~='base-dialog'] {
  display: flex;
  flex-direction: column;
  max-width: 100%;
  max-height: 100%;
  padding: 0;
  overflow: hidden;
  border: var(--studio-dialog-border, 0);
  border-radius: var(--studio-dialog-radius, var(--td-radius-default));
  box-shadow: var(--td-shadow-3);
}

[data-component~='base-dialog-host'] .t-dialog__header {
  flex-shrink: 0;
  min-height: 40px;
  padding: 8px 12px;
  border-bottom: 1px solid var(--td-border-level-1-color);
  font: var(--td-font-body-medium);
}

[data-component~='base-dialog-host'] .t-dialog__header-content {
  min-width: 0;
  align-items: center;
  gap: 8px;
}

[data-component~='base-dialog__heading'] {
  display: flex;
  flex: 1;
  min-width: 0;
  align-items: center;
  gap: 6px;
  overflow-wrap: anywhere;
}

[data-component~='base-dialog__header-actions'] {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

/* 标题图标规则也会匹配操作按钮；恢复按钮的图标尺寸及间距。 */
[data-component~='base-dialog-host']
  .t-dialog__header
  [data-component~='base-dialog__header-actions']
  .t-button
  .t-icon {
  font-size: var(--td-font-size-body-large);
  margin-right: 0;
}

[data-component~='base-dialog-host']
  .t-dialog__header
  [data-component~='base-dialog__header-actions']
  .t-button.t-size-s
  .t-icon {
  font-size: var(--td-font-size-body-medium);
}

[data-component~='base-dialog-host']
  .t-dialog__header
  [data-component~='base-dialog__header-actions']
  .t-button.t-size-l
  .t-icon {
  font-size: var(--td-font-size-title-large);
}

[data-component~='base-dialog__close'] {
  display: flex;
  width: 24px;
  height: 24px;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: var(--td-radius-default);
  background: transparent;
  color: var(--td-text-color-secondary);
  cursor: pointer;
}

[data-component~='base-dialog__close']:hover {
  background: var(--td-bg-color-container-hover);
  color: var(--td-text-color-primary);
}

[data-component~='base-dialog__close']:focus-visible {
  outline: 1px solid var(--td-brand-color);
}

[data-component~='base-dialog-host'] .t-dialog__body {
  display: flex;
  flex: 1;
  min-height: 0;
  padding: 0;
  color: var(--td-text-color-primary);
}

[data-component~='base-dialog__content'] {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  padding: 12px 16px;
}

[data-component~='base-dialog-host--flush']
  [data-component~='base-dialog__content'] {
  padding: 0;
}

[data-component~='base-dialog-host'] .t-dialog__footer {
  display: flex;
  flex-shrink: 0;
  justify-content: flex-end;
  padding: 10px 16px;
  border-top: 1px solid var(--td-border-level-1-color);
}
</style>
