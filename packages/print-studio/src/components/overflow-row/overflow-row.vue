<script setup lang="ts" generic="Item extends { key: string }">
import type { ComponentPublicInstance } from 'vue'

import { useResizeObserver } from '@vueuse/core'
import { computed, onBeforeUnmount, ref, shallowReactive, watch } from 'vue'

import { useClassPrefix } from '../../composables/use-class-prefix'
import { usePopupLayer } from '../popup-layer/use-popup-layer'

const bem = useClassPrefix()
const props = defineProps<{
  items: readonly Item[]
  moreLabel: string
}>()
const root = ref<HTMLElement>()
const trigger = ref<HTMLElement>()
const overflowHosts = shallowReactive(new Map<string, HTMLElement>())
const itemElements = shallowReactive(new Map<string, HTMLElement>())
const widths = ref<Record<string, number>>({})
const availableWidth = ref(0)
const triggerWidth = ref(0)
const popupVisible = ref(false)
let measureFrame: number | undefined
const { popupProps } = usePopupLayer(
  { onVisibleChange: changePopupVisibility },
  'popupProps',
  popupVisible,
)
const observedElements = computed(() => {
  return [root.value, trigger.value, ...itemElements.values()].filter(
    (element): element is HTMLElement => Boolean(element),
  )
})
const visibleCount = computed(() => {
  const gap = 8
  const sizes = props.items.map((item) => widths.value[item.key])
  if (sizes.some((width) => width === undefined)) {
    return props.items.length
  }
  const total = sizes.reduce((sum, width) => sum + width, 0)
  if (total + Math.max(0, sizes.length - 1) * gap <= availableWidth.value) {
    return sizes.length
  }
  let used = triggerWidth.value
  let count = 0
  for (const width of sizes) {
    used += width + gap
    if (used > availableWidth.value) {
      break
    }
    count++
  }
  return count
})

function setItemElement(
  key: string,
  element: ComponentPublicInstance | Element | null,
): void {
  if (element instanceof HTMLElement) {
    itemElements.set(key, element)
  } else {
    itemElements.delete(key)
  }
}

function changePopupVisibility(visible: boolean): void {
  popupVisible.value = visible
}

function setOverflowHost(
  key: string,
  element: ComponentPublicInstance | Element | null,
): void {
  if (element instanceof HTMLElement) {
    overflowHosts.set(key, element)
  } else {
    overflowHosts.delete(key)
  }
}

function measure(): void {
  const available = root.value?.clientWidth ?? 0
  const triggerSize = trigger.value?.getBoundingClientRect().width ?? 0
  const nextWidths = { ...widths.value }
  let widthsChanged = false
  for (const [key, element] of itemElements) {
    const width = element.getBoundingClientRect().width
    if (width > 0 && width !== nextWidths[key]) {
      nextWidths[key] = width
      widthsChanged = true
    }
  }
  if (availableWidth.value !== available) {
    availableWidth.value = available
  }
  if (triggerWidth.value !== triggerSize) {
    triggerWidth.value = triggerSize
  }
  if (widthsChanged) {
    widths.value = nextWidths
  }
}

/** 改变可见项会重新排版，因此在下一帧合并测量，避开观察器当前轮的通知。 */
function scheduleMeasure(): void {
  if (measureFrame !== undefined) {
    return
  }
  measureFrame = requestAnimationFrame(() => {
    measureFrame = undefined
    measure()
  })
}

watch(visibleCount, (count) => {
  if (count === props.items.length) {
    popupVisible.value = false
  }
})

useResizeObserver(observedElements, scheduleMeasure)

onBeforeUnmount(() => {
  if (measureFrame !== undefined) {
    cancelAnimationFrame(measureFrame)
  }
})
</script>

<template>
  <div ref="root" data-component="overflow-row" :class="bem('overflow-row')">
    <teleport
      v-for="(item, index) in items"
      :key="item.key"
      :to="overflowHosts.get(item.key) ?? root ?? 'body'"
      :disabled="index < visibleCount || !overflowHosts.has(item.key)"
    >
      <div
        :ref="(element) => setItemElement(item.key, element)"
        data-component="overflow-row__item"
        :data-measuring="index >= visibleCount && !overflowHosts.has(item.key)"
        :class="[
          bem('overflow-row__item'),
          {
            [bem('overflow-row__item--measuring')]:
              index >= visibleCount && !overflowHosts.has(item.key),
          },
        ]"
        :inert="index >= visibleCount && !overflowHosts.has(item.key)"
        :aria-hidden="
          index >= visibleCount && !overflowHosts.has(item.key)
            ? true
            : undefined
        "
      >
        <slot :item="item" />
      </div>
    </teleport>
    <div
      ref="trigger"
      data-component="overflow-row__trigger"
      :data-measuring="visibleCount === items.length"
      :class="[
        bem('overflow-row__trigger'),
        {
          [bem('overflow-row__trigger--measuring')]:
            visibleCount === items.length,
        },
      ]"
      :inert="visibleCount === items.length"
      :aria-hidden="visibleCount === items.length ? true : undefined"
    >
      <t-popup
        v-bind="popupProps"
        :visible="popupVisible"
        :destroy-on-close="false"
        trigger="click"
        placement="bottom-left"
      >
        <t-button variant="outline" :aria-label="moreLabel">
          {{ moreLabel }}
        </t-button>
        <template #content>
          <div
            data-component="overflow-row__popup"
            class="flex flex-col items-start gap-3 overflow-auto p-2"
            :class="bem('overflow-row__popup')"
          >
            <div
              v-for="item in items"
              :key="item.key"
              :ref="(element) => setOverflowHost(item.key, element)"
              data-component="overflow-row__host"
              :class="bem('overflow-row__host')"
            ></div>
          </div>
        </template>
      </t-popup>
    </div>
  </div>
</template>

<style scoped>
[data-component='overflow-row'] {
  position: relative;
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 8px;
  overflow: hidden;
}
[data-component='overflow-row__item'],
[data-component='overflow-row__trigger'] {
  flex-shrink: 0;
  width: max-content;
}
[data-component='overflow-row__item'][data-measuring='true'],
[data-component='overflow-row__trigger'][data-measuring='true'] {
  position: fixed;
  top: 0;
  left: 0;
  visibility: hidden;
  pointer-events: none;
}
[data-component='overflow-row__popup'] {
  max-width: calc(100vw - 48px);
  max-height: min(480px, 70vh);
}
[data-component='overflow-row__host']:empty {
  display: none;
}
</style>
