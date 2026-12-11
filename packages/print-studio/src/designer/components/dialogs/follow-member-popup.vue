<script setup lang="ts">
import { inject, useId, useTemplateRef, watch } from 'vue'

import type { ElementNode } from '../../../core/types'

import { PopupContainerKey } from '../../../components/popup-layer/container'
import { usePopupLayer } from '../../../components/popup-layer/use-popup-layer'
import { useKeyboardShortcuts } from '../../../composables/use-keyboard-shortcuts'
import { trans } from '../../../locales/runtime'
import Icon from '../ui/icon.vue'
import FollowMemberList from './follow-member-list.vue'

/**
 * 在关系卡片上显示成员数量，并以浮层提供逐项定位。
 *
 * @example
 * ```vue
 * <follow-member-popup v-model:open="open" :members="members" @locate="locateMember" />
 * ```
 */
const props = defineProps<{
  members: readonly Pick<ElementNode, 'id' | 'name'>[]
}>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ locate: [id: string] }>()
const contentId = useId()
const trigger = useTemplateRef('trigger')
const memberList = useTemplateRef('memberList')
const popupContainer = inject(PopupContainerKey, undefined)
const { popupProps } = usePopupLayer(() => {
  return {
    attach: (anchor) =>
      getDialogPanel(anchor) ?? popupContainer?.() ?? document.body,
    destroyOnClose: true,
    onVisibleChange,
    overlayClassName: 'data-[popper-reference-hidden]:invisible',
    overlayInnerClassName: 'p-0!',
    placement: 'bottom-right',
    trigger: 'click',
    visible: open.value,
  }
})

/** 将成员浮层保留在对话框内，使焦点和 Escape 仍按同一弹窗栈管理。 */
function getDialogPanel(
  anchor: HTMLElement | null | undefined = trigger.value,
): HTMLElement | null | undefined {
  return anchor?.closest<HTMLElement>('[data-dialog-panel]')
}

function onVisibleChange(visible: boolean): void {
  open.value = visible
}

function closeFromKeyboard(event: KeyboardEvent): void {
  event.stopPropagation()
  open.value = false
  trigger.value?.focus({ preventScroll: true })
}

useKeyboardShortcuts([{ run: closeFromKeyboard, shortcut: 'Escape' }], {
  enabled: open,
  target: () => getDialogPanel() ?? trigger.value,
})

watch(
  memberList,
  (list, _previous, onCleanup) => {
    if (!list || !open.value) {
      return
    }
    // 弹层进场的初始帧不可见，等进场样式生效后再转移焦点。
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => list.focus())
    })
    onCleanup(() => cancelAnimationFrame(frame))
  },
  { flush: 'post' },
)
</script>

<template>
  <t-popup v-bind="popupProps">
    <button
      ref="trigger"
      data-part="follow-member-popup__trigger"
      type="button"
      class="flex min-h-(--td-comp-size-m) w-full min-w-0 items-center gap-2 rounded bg-panel-2 px-2 text-left text-xs hover:bg-accent/10 focus-visible:outline-2 focus-visible:outline-focus-border"
      :aria-controls="open ? contentId : undefined"
      :aria-expanded="open"
    >
      <span class="min-w-0 truncate">
        {{ trans('designer.followBlock.membersLabel') }}
      </span>
      <span class="min-w-0 truncate text-ink-dim">
        {{
          trans('designer.followBlock.membersCount', {
            count: props.members.length,
          })
        }}
      </span>
      <icon
        name="chevron-down"
        class="ml-auto size-4 shrink-0 text-ink-dim"
        :class="{ 'rotate-180': open }"
      />
    </button>
    <template #content>
      <follow-member-list
        v-if="open"
        :id="contentId"
        ref="memberList"
        class="w-64 max-w-[calc(100vw-64px)]"
        :members="props.members"
      >
        <template #default="{ member }">
          <button
            type="button"
            class="block w-full truncate px-2 py-1 text-left text-accent hover:bg-panel-2 hover:underline focus-visible:-outline-offset-2"
            :title="member.name"
            @click="emit('locate', member.id)"
          >
            {{ member.name }}
          </button>
        </template>
      </follow-member-list>
    </template>
  </t-popup>
</template>
