<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'

import type { Rect } from '../../../core/geometry'
import type { FollowBlock } from '../../../core/types'
import type { MenuItemAction } from '../../commands/menu-types'

import { usePopupLayer } from '../../../components/popup-layer/use-popup-layer'
import { useClassPrefix } from '../../../composables/use-class-prefix'
import { useKeyboardShortcuts } from '../../../composables/use-keyboard-shortcuts'
import { trans } from '../../../locales/runtime'
import { commandMenuItems } from '../../commands/menu-adapter'
import { useEditorContext } from '../../context/editor-context'
import Icon from '../ui/icon.vue'
import MenuItems from '../ui/menu-items.vue'

const bem = useClassPrefix()
const props = defineProps<{
  blocks: FollowBlock[]
  bounds: Rect
  pxPerMm: number
  targetName: string
}>()
const emit = defineEmits<{
  groupContextMenu: [event: MouseEvent, block: FollowBlock]
}>()
const ctx = useEditorContext()
const trigger = ref<HTMLButtonElement>()
const picker = ref<HTMLElement>()
const open = ref(false)
const pickerId = useId()
const { popupProps } = usePopupLayer(() => {
  return { onVisibleChange, visible: open.value }
})
const title = computed(() => {
  const [block] = props.blocks
  if (props.blocks.length === 1 && block) {
    return trans('designer.followBlock.overflowSelect', { name: block.name })
  }
  return trans('designer.followBlock.overflowCount', {
    count: props.blocks.length,
    target: props.targetName,
  })
})
const items = computed(() => {
  return commandMenuItems(
    ctx.commands,
    props.blocks.map((block) => {
      return { args: [block.id], id: 'data.selectFollow', label: block.name }
    }),
    execute,
  )
})
const singleAction = computed(() => {
  const [item] = items.value
  return props.blocks.length === 1 && item?.type === 'item' ? item : undefined
})
const badgeStyle = computed(() => {
  const { bounds, pxPerMm } = props
  return {
    '--follow-target-right': `${(bounds.x + bounds.width) * pxPerMm}px`,
    '--follow-target-top': `${bounds.y * pxPerMm}px`,
  }
})

function execute(id: string, ...args: unknown[]): void {
  void ctx.commands.dispatch(id, ...args)
}

function selectSingle(): void {
  const item = singleAction.value
  if (item && !item.disabled) {
    item.action()
  }
}

/** 将键盘焦点从角标移入独立挂载的名单。 */
function focusPicker(event: KeyboardEvent): void {
  const first = picker.value?.querySelector<HTMLButtonElement>(
    'button:not(:disabled)',
  )
  if (first) {
    event.preventDefault()
    first.focus({ preventScroll: true })
  }
}

function closePicker(): void {
  open.value = false
  trigger.value?.focus({ preventScroll: true })
}

function choose(item: MenuItemAction): void {
  closePicker()
  item.action()
}

function onVisibleChange(visible: boolean): void {
  open.value = visible && props.blocks.length > 1
}

/** 右键操作单一目标；多个组且没有唯一匹配时先展示名单。 */
function onContextMenu(event: MouseEvent): void {
  const store = ctx.store()
  const matches = props.blocks.filter((block) => {
    return block.elementIds.every((id) => store.selection.has(id))
  })
  const candidates = props.blocks.length === 1 ? props.blocks : matches
  const [block] = candidates.length === 1 ? candidates : []
  if (block) {
    open.value = false
    emit('groupContextMenu', event, block)
  } else {
    onVisibleChange(true)
  }
}

useKeyboardShortcuts(
  [
    { run: closePicker, shortcut: 'Escape' },
    { preventDefault: false, run: focusPicker, shortcut: ['Tab', 'ArrowDown'] },
  ],
  { enabled: open, isolate: true, target: trigger },
)

useKeyboardShortcuts([{ run: closePicker, shortcut: 'Escape' }], {
  enabled: open,
  isolate: true,
  target: picker,
})

watch(
  () => props.blocks.length,
  (count) => {
    if (count < 2) {
      open.value = false
    }
  },
)
</script>

<template>
  <div
    class="pointer-events-none absolute top-[clamp(0px,calc(var(--follow-target-top)+var(--spacing)),calc(100%-var(--follow-badge-height)))] right-[max(0px,calc(100%-var(--follow-target-right)+var(--spacing)))] left-0 z-canvas-repeat-label flex justify-end-safe [--follow-badge-height:calc(var(--spacing)*4.5)]"
    :style="badgeStyle"
  >
    <t-popup
      v-bind="popupProps"
      trigger="click"
      placement="bottom-right"
      destroy-on-close
      :disabled="blocks.length < 2"
    >
      <button
        ref="trigger"
        data-component="follow-overlay__overflow-badge"
        :class="bem('follow-overlay__overflow-badge')"
        type="button"
        class="pointer-events-auto flex h-(--follow-badge-height) min-w-7 shrink-0 items-center justify-center gap-0.5 rounded-sm border border-warning/50 bg-warning-surface px-0.5 text-caption font-semibold leading-none text-warning tabular-nums hover:border-warning focus-visible:outline-2 focus-visible:outline-warning"
        :aria-expanded="blocks.length > 1 ? open : undefined"
        :aria-disabled="
          blocks.length === 1 && (!singleAction || singleAction.disabled)
            ? true
            : undefined
        "
        :aria-controls="open ? pickerId : undefined"
        :aria-label="title"
        :title="open ? undefined : title"
        @pointerdown.stop
        @click.stop="selectSingle"
        @dblclick.stop
        @contextmenu.stop.prevent="onContextMenu"
      >
        <icon name="warning" class="h-3 w-3 shrink-0" />
        {{ blocks.length }}
      </button>
      <template #content>
        <div
          :id="pickerId"
          ref="picker"
          data-component="follow-overlay__overflow-picker"
          class="max-h-56 w-40 overflow-auto wrap-anywhere"
        >
          <menu-items :items="items" @select="choose" />
        </div>
      </template>
    </t-popup>
  </div>
</template>
