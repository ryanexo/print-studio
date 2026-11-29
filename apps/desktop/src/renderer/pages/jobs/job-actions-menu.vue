<script setup lang="ts">
import type { PopupInstanceFunctions } from 'tdesign-vue-next'

import { computed, nextTick, ref, watch } from 'vue'

import type {
  DesktopJob,
  JobAction,
  JobReorderTarget,
} from '@/shared/contracts'

import ClientIcon from '@/renderer/components/client-icon.vue'
import {
  canActOnJob,
  canEditJob,
  canPreviewJob,
  canReorderJob,
  jobActions,
} from '@/renderer/services/job-console'

import { useJobActions } from './job-actions-context'
import { label } from './job-labels'

/** 为当前可见任务提供共享的行操作弹层及键盘导航。 */
const props = defineProps<{ rows: DesktopJob[]; variant?: 'history' }>()
const {
  actionDisabled,
  actionLabel,
  openDetails,
  requestAction,
  requestEdit,
  requestPreview,
  requestReorder,
} = useJobActions()
const historyActionIcons: Partial<
  Record<JobAction, 'delete' | 'print' | 'refresh'>
> = {
  remove: 'delete',
  reprint: 'print',
  retry: 'refresh',
}
const contextJobId = ref('')
const contextPopup = ref<PopupInstanceFunctions>()
const contextPlacement = ref<'bottom-left' | 'bottom-right'>('bottom-left')
const contextMenu = ref<HTMLElement>()
const contextPosition = ref({ left: '0px', top: '0px' })
let menuTrigger: HTMLElement | undefined
const job = computed(() =>
  props.rows.find((row) => row.id === contextJobId.value),
)

/** 将详情入口的焦点交接给面板。 */
function showDetails(job: DesktopJob): void {
  const trigger = menuTrigger
  closeMenu()
  openDetails(job, trigger)
}

/** 收起菜单后执行操作，并保留可能打开详情时所需的触发元素。 */
function applyAction(action: JobAction, job: DesktopJob): void {
  const trigger = menuTrigger
  closeMenu(true)
  requestAction(action, job, undefined, trigger)
}

/** 收起菜单后打开编辑或预览弹层。 */
function openDialog(
  open: (job: DesktopJob, trigger?: EventTarget | null) => void,
  target: DesktopJob,
): void {
  const trigger = menuTrigger
  closeMenu()
  open(target, trigger)
}

/** 收起菜单后调整队列顺序。 */
function applyReorder(target: JobReorderTarget, targetJob: DesktopJob): void {
  closeMenu(true)
  requestReorder(targetJob, target)
}

/** 收起菜单；按 Escape 或执行操作时还原焦点。 */
function closeMenu(restoreFocus = false): void {
  if (restoreFocus) {
    menuTrigger?.focus()
  }
  contextJobId.value = ''
  menuTrigger = undefined
}

/** 将同一个弹层定位到操作按钮或右键坐标。 */
function openContextMenu(
  event: MouseEvent,
  job: DesktopJob,
  row = event.currentTarget,
): void {
  if (!(row instanceof HTMLElement)) {
    return
  }
  if (event.type === 'contextmenu') {
    event.preventDefault()
    event.stopPropagation()
  } else if (contextJobId.value === job.id) {
    closeMenu(true)
    return
  }
  const button = row.matches('button')
    ? row
    : row.querySelector<HTMLButtonElement>('[aria-controls="job-actions"]')
  const anchor = (button ?? row).getBoundingClientRect()
  const pointer =
    event.type === 'contextmenu' && Boolean(event.clientX || event.clientY)
  menuTrigger = button ?? undefined
  contextPlacement.value = pointer ? 'bottom-left' : 'bottom-right'
  contextPosition.value = {
    left: `${pointer ? event.clientX : anchor.right}px`,
    top: `${pointer ? event.clientY : anchor.bottom}px`,
  }
  contextJobId.value = job.id
  void nextTick(() => contextPopup.value?.update?.())
}

/** 在弹层内切换焦点，或从键盘关闭弹层。 */
function handleMenuKeydown(event: KeyboardEvent): void {
  if (event.key === 'Tab') {
    closeMenu(true)
    return
  }
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    closeMenu(true)
    return
  }
  if (!['ArrowDown', 'ArrowUp', 'End', 'Home'].includes(event.key)) {
    return
  }
  const buttons = Array.from(
    contextMenu.value?.querySelectorAll<HTMLButtonElement>(
      'button:not(:disabled)',
    ) ?? [],
  )
  const index = buttons.findIndex((button) => button === document.activeElement)
  if (!buttons.length) {
    return
  }
  const offset = event.key === 'ArrowDown' ? 1 : -1
  let next = event.key === 'ArrowUp' ? buttons.length - 1 : 0
  if (index !== -1) {
    next = (index + offset + buttons.length) % buttons.length
  }
  if (event.key === 'Home') {
    next = 0
  }
  if (event.key === 'End') {
    next = buttons.length - 1
  }
  event.preventDefault()
  buttons[next]?.focus()
}
watch(
  [contextMenu, contextJobId],
  ([menu]) => {
    menu?.querySelector<HTMLElement>('button:not(:disabled)')?.focus()
  },
  { flush: 'post' },
)
watch(
  () => props.rows,
  (visible) => {
    if (!visible.some((job) => job.id === contextJobId.value)) {
      closeMenu()
    }
  },
)

defineExpose({ closeMenu, contextJobId, openContextMenu })
</script>

<template>
  <t-popup
    ref="contextPopup"
    :visible="Boolean(job)"
    trigger="click"
    :placement="contextPlacement"
    :show-arrow="false"
    destroy-on-close
    :overlay-inner-style="{ padding: '4px' }"
    @visible-change="(visible: boolean) => !visible && closeMenu()"
  >
    <span
      aria-hidden="true"
      data-job-menu-anchor
      class="pointer-events-none fixed size-px"
      :style="contextPosition"
    ></span>
    <template #content>
      <div
        v-if="job"
        id="job-actions"
        ref="contextMenu"
        :class="variant === 'history' ? 'grid min-w-28' : 'grid min-w-40'"
        role="group"
        :aria-label="label('operations')"
        @keydown="handleMenuKeydown"
      >
        <t-button
          variant="text"
          class="w-full justify-start! text-left"
          @click="showDetails(job)"
        >
          <template v-if="variant === 'history'" #icon>
            <client-icon class="size-4" name="document" />
          </template>
          {{
            label(variant === 'history' ? 'historyActions.details' : 'details')
          }}
        </t-button>
        <t-button
          v-if="canPreviewJob(job)"
          variant="text"
          class="w-full justify-start! text-left"
          @click="openDialog(requestPreview, job)"
        >
          <template v-if="variant === 'history'" #icon>
            <client-icon class="size-4" name="eye" />
          </template>
          {{
            label(
              variant === 'history'
                ? 'historyActions.preview'
                : 'actions.preview',
            )
          }}
        </t-button>
        <template v-for="action in jobActions" :key="action">
          <t-button
            v-if="
              canActOnJob(job, action) &&
              (variant !== 'history' || historyActionIcons[action])
            "
            variant="text"
            class="w-full justify-start! text-left"
            :theme="action === 'remove' ? 'danger' : 'default'"
            :disabled="actionDisabled"
            @click="applyAction(action, job)"
          >
            <template v-if="variant === 'history'" #icon>
              <client-icon
                v-if="historyActionIcons[action]"
                class="size-4"
                :name="historyActionIcons[action]"
              />
            </template>
            {{
              variant === 'history'
                ? label(`historyActions.${action}`)
                : actionLabel(job, action)
            }}
          </t-button>
        </template>
        <t-button
          v-if="canEditJob(job)"
          variant="text"
          class="w-full justify-start! text-left"
          :disabled="actionDisabled"
          @click="openDialog(requestEdit, job)"
        >
          {{ label('actions.edit') }}
        </t-button>
        <t-button
          v-if="canReorderJob(job)"
          variant="text"
          class="w-full justify-start! text-left"
          :disabled="actionDisabled"
          @click="applyReorder('top', job)"
        >
          {{ label('actions.top') }}
        </t-button>
      </div>
    </template>
  </t-popup>
</template>
