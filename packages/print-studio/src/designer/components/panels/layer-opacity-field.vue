<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import { usePopupLayer } from '../../../components/popup-layer/use-popup-layer'
import { useClassPrefix } from '../../../composables/use-class-prefix'
import { useKeyboardShortcuts } from '../../../composables/use-keyboard-shortcuts'
import { trans } from '../../../locales/runtime'
import { useEditorContext } from '../../context/editor-context'
import SliderField from '../forms/slider-field.vue'
import ValidatedNumberField from '../forms/validated-number-field.vue'
import Icon from '../ui/icon.vue'

/** 图层面板的不透明度字段；拖动期间实时更新，手势结束时提交历史。 */
const bem = useClassPrefix()
const store = useEditorContext().store()
const selected = computed(() => store.selection.single)
const disabled = computed(
  () => !selected.value || store.selection.isLocked(selected.value),
)
const percent = computed(() =>
  selected.value ? Math.round(selected.value.opacity * 100) : undefined,
)
const open = ref(false)
const popup = ref<HTMLElement>()
const slider = ref<InstanceType<typeof SliderField>>()
const toggle = ref<HTMLButtonElement>()
let pending = false
const popupPosition = {
  modifiers: [
    { name: 'offset', options: { offset: [12, 6] } },
    { name: 'preventOverflow', options: { padding: 8 } },
  ],
}

const { popupProps } = usePopupLayer(() => {
  return {
    disabled: disabled.value,
    onVisibleChange: setOpen,
    visible: open.value,
  }
})

useKeyboardShortcuts([{ run: closeFromKeyboard, shortcut: 'Escape' }], {
  enabled: open,
  target: popup,
})
useKeyboardShortcuts(
  [
    { run: closeFromKeyboard, shortcut: 'Escape' },
    { run: enterSlider, shortcut: ['Tab', 'ArrowDown'] },
  ],
  { enabled: open, target: toggle },
)

/** 从触发按钮进入传送到弹层容器的滑块。 */
function enterSlider(event: KeyboardEvent): void {
  event.stopPropagation()
  slider.value?.focus()
}

function setOpen(value: boolean): void {
  if (!value) {
    commitSlider()
  }
  open.value = value
}

function closeFromKeyboard(event: KeyboardEvent): void {
  event.stopPropagation()
  setOpen(false)
  toggle.value?.focus()
}

function updatePercent(value: number | undefined): void {
  if (selected.value && !disabled.value && value !== undefined) {
    store.element.update(selected.value.id, { opacity: value / 100 })
  }
}

function moveSlider(value: number): void {
  if (!selected.value || disabled.value) {
    return
  }
  store.element.update(
    selected.value.id,
    { opacity: value / 100 },
    { transient: true },
  )
  pending = true
}

function commitSlider(): void {
  if (pending) {
    pending = false
    store.history.commit()
  }
}

watch([() => selected.value?.id, disabled], () => setOpen(false))
</script>

<template>
  <div class="flex min-w-0 shrink-0 items-center gap-1.5">
    <span class="layer-opacity__label whitespace-nowrap text-ink-dim">
      {{ trans('designer.layersPanel.opacityLabel') }}
    </span>
    <div
      class="flex h-[26px] w-[76px] items-stretch rounded-sm border border-edge-2 bg-panel focus-within:border-focus-border data-[disabled=true]:bg-panel-2 data-[open=true]:border-focus-border"
      :data-disabled="disabled"
      :data-open="open"
    >
      <validated-number-field
        data-component="layers-panel__opacity"
        :class="bem('layers-panel__opacity')"
        class="layer-opacity__number min-w-0 flex-1"
        compact
        integer
        theme="normal"
        size="small"
        suffix="%"
        :placeholder="trans('designer.layersPanel.opacityUnavailable')"
        :min="0"
        :max="100"
        :disabled="disabled"
        :model-value="percent"
        :aria-label="trans('designer.layersPanel.opacityPercentLabel')"
        @change="updatePercent"
      />
      <t-popup
        v-bind="popupProps"
        trigger="click"
        placement="bottom"
        :popper-options="popupPosition"
      >
        <button
          ref="toggle"
          type="button"
          class="w-[23px] rounded-e-[3px] border-s border-edge-2 aria-expanded:bg-accent-soft flex shrink-0 items-center justify-center focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus-border enabled:cursor-pointer enabled:hover:bg-panel-3 disabled:text-ink-disabled"
          :aria-label="trans('designer.layersPanel.opacitySliderLabel')"
          :title="trans('designer.layersPanel.opacitySliderLabel')"
          :aria-expanded="open"
          :disabled="disabled"
        >
          <icon name="chevron-down" class="size-3.5" />
        </button>
        <template #content>
          <div
            v-if="open"
            ref="popup"
            class="w-[min(240px,calc(100vw-48px))] px-1.5 py-1 text-xs select-none"
            data-component="layers-panel__opacity-popup"
          >
            <div class="flex items-center justify-between gap-3 text-ink-dim">
              <span>{{ trans('designer.layersPanel.opacityLabel') }}</span>
              <output
                aria-hidden="true"
                class="font-medium text-ink tabular-nums"
              >
                {{ percent }}%
              </output>
            </div>
            <slider-field
              ref="slider"
              class="mt-1 min-h-[26px]"
              :class="bem('layers-panel__slider')"
              data-component="layers-panel__slider"
              :label="trans('designer.layersPanel.opacityLabel')"
              :model-value="percent ?? 100"
              :value-text="`${percent}%`"
              :disabled="disabled"
              @change="moveSlider"
              @commit="commitSlider"
            />
          </div>
        </template>
      </t-popup>
    </div>
  </div>
</template>

<style scoped>
.layer-opacity__number :deep(.t-input) {
  min-block-size: 0;
  block-size: 24px;
  padding-inline: 4px 2px;
  border: 0;
  border-radius: 3px 0 0 3px;
  background: transparent;
  box-shadow: none;
}

.layer-opacity__number :deep(.t-input__inner) {
  min-inline-size: 0;
  padding-inline: 0;
  text-align: end;
  font-variant-numeric: tabular-nums;
}

.layer-opacity__number :deep(input + .t-input__suffix) {
  margin-inline-start: 2px;
  margin-inline-end: 1px;
}

@container (width < 185px) {
  .layer-opacity__label {
    display: none;
  }
}
</style>
