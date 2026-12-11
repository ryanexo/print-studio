<script setup lang="ts">
import { computed, ref } from 'vue'

import type {
  TableBorders,
  TableBorderStyle,
} from '../../../elements/table/table-style'

import { PopupLayerSelect } from '../../../components/popup-layer/popup-layer-select'
import { useClassPrefix } from '../../../composables/use-class-prefix'
import { isPlainObject } from '../../../core/data-context'
import {
  defaultTableBorderStyle,
  isVisibleColor,
} from '../../../elements/table/table-style'
import { trans } from '../../../locales/runtime'
import DesignerField from '../forms/designer-field.vue'
import ValidatedNumberField from '../forms/validated-number-field.vue'
import FormBlock from '../ui/form-block.vue'
import FieldColor from './field-color.vue'
import FieldInheritanceMode from './field-inheritance-mode.vue'

/**
 * 表格边框组合控件：full 模式编辑整个 TableBorders（模式 + 外框 + 内线 +
 * 四边独立覆盖）；sideMode 模式编辑单个 TableBorderStyle（如表头底部边框）。
 */
const bem = useClassPrefix()
const props = defineProps<{
  inheritable?: boolean
  inheritedBorders?: TableBorders
  presets?: boolean
  /** 单边模式：只编辑一个 TableBorderStyle 对象 */
  sideMode?: string
}>()

const emit = defineEmits<{
  commit: []
}>()

const model = defineModel<unknown>()
type Target =
  | 'all'
  | 'bottom'
  | 'headerBottom'
  | 'inner'
  | 'left'
  | 'outer'
  | 'right'
  | 'top'
const target = ref<Target>('all')
const perimeter = ['top', 'bottom', 'left', 'right'] as const

const modeOptions = computed(() => {
  return [
    { label: trans('designer.fieldBorders.modeAllOption'), value: 'all' },
    { label: trans('designer.fieldBorders.modeOuterOption'), value: 'outer' },
    {
      label: trans('designer.fieldBorders.modeHorizontalOption'),
      value: 'horizontal',
    },
    {
      label: trans('designer.fieldBorders.modeVerticalOption'),
      value: 'vertical',
    },
    ...(props.presets || borders.value.mode === 'threeLine'
      ? [
          {
            label: trans('designer.tableWorkspace.threeLine'),
            value: 'threeLine',
          },
        ]
      : []),
    { label: trans('designer.tableWorkspace.noInnerEdges'), value: 'none' },
  ]
})

const lineStyleOptions = computed(() => {
  return [
    { label: trans('designer.fieldBorders.solidOption'), value: 'solid' },
    { label: trans('designer.fieldBorders.dashedOption'), value: 'dashed' },
    { label: trans('designer.fieldBorders.dottedOption'), value: 'dotted' },
  ]
})

const fallback = defaultTableBorderStyle()

const single = computed<TableBorderStyle>(() => {
  return isPlainObject(model.value)
    ? (model.value as unknown as TableBorderStyle)
    : { ...fallback }
})

const borders = computed<TableBorders>(() => {
  if (!isPlainObject(model.value)) {
    if (props.inheritedBorders) {
      return { ...props.inheritedBorders }
    }
    return {
      inner: { ...fallback },
      mode: 'all',
      outer: { ...fallback },
    }
  }
  const raw = model.value as unknown as Partial<TableBorders>
  return {
    bottom: raw.bottom ? { ...raw.bottom } : undefined,
    headerBottom: raw.headerBottom ? { ...raw.headerBottom } : undefined,
    inner: raw.inner ?? { ...fallback },
    left: raw.left ? { ...raw.left } : undefined,
    mode: raw.mode ?? 'all',
    outer: raw.outer ?? { ...fallback },
    right: raw.right ? { ...raw.right } : undefined,
    top: raw.top ? { ...raw.top } : undefined,
  }
})

const targetOptions = computed(() => [
  { label: trans('designer.tableWorkspace.allEdges'), value: 'all' },
  { label: trans('designer.tableWorkspace.outerEdges'), value: 'outer' },
  { label: trans('designer.tableWorkspace.innerEdges'), value: 'inner' },
  { label: trans('elements.tableElement.topAlignOption'), value: 'top' },
  { label: trans('elements.tableElement.bottomAlignOption'), value: 'bottom' },
  { label: trans('designer.fieldTable.leftAlignOption'), value: 'left' },
  { label: trans('designer.fieldTable.rightAlignOption'), value: 'right' },
  ...(props.presets
    ? [
        {
          label: trans('designer.tableWorkspace.headerEdge'),
          value: 'headerBottom',
        },
      ]
    : []),
])
const presetOptions = computed(
  () =>
    [
      {
        label: trans('designer.fieldBorders.modeAllOption'),
        path: 'M4 4h16v16H4z M4 12h16 M12 4v16',
        value: 'all',
      },
      {
        label: trans('designer.fieldBorders.modeOuterOption'),
        path: 'M4 4h16v16H4z',
        value: 'outer',
      },
      {
        label: trans('designer.tableWorkspace.threeLine'),
        path: 'M4 4h16 M4 9h16 M4 20h16',
        value: 'threeLine',
      },
      {
        label: trans('designer.fieldBorders.modeNoneOption'),
        path: 'M4 4h16v16H4z',
        value: 'none',
      },
    ] as const,
)
const currentPreset = computed(() => {
  const value = borders.value
  if (perimeter.some((side) => value[side]) || value.headerBottom) {
    return undefined
  }
  if (value.mode === 'none' && isVisibleColor(value.outer.color)) {
    return undefined
  }
  return value.mode
})
const editKeys = computed<Exclude<Target, 'all'>[]>(() => {
  const value = borders.value
  const outerKeys = perimeter.filter((side) => {
    return (
      value[side] &&
      (value.mode !== 'threeLine' || side === 'top' || side === 'bottom')
    )
  })
  const hasInner = ['all', 'horizontal', 'threeLine', 'vertical'].includes(
    value.mode,
  )
  const innerKeys: Exclude<Target, 'all'>[] = []
  if (hasInner || target.value === 'inner') {
    innerKeys.push('inner')
  }
  if (value.headerBottom) {
    innerKeys.push('headerBottom')
  }
  switch (target.value) {
    case 'all':
      return ['outer', ...outerKeys, ...innerKeys]
    case 'inner':
      return innerKeys
    case 'outer':
      return ['outer', ...outerKeys]
    default:
      return [target.value]
  }
})
const styles = computed(() =>
  props.sideMode ? [single.value] : editKeys.value.map(readStyle),
)
const common = computed(() => {
  const first = styles.value[0] ?? fallback
  return {
    color: styles.value.every((style) => style.color === first.color)
      ? first.color
      : undefined,
    style: styles.value.every((style) => style.style === first.style)
      ? first.style
      : undefined,
    width: styles.value.every((style) => style.width === first.width)
      ? first.width
      : undefined,
  }
})

function readStyle(key: Exclude<Target, 'all'>): TableBorderStyle {
  const value = borders.value
  return value[key] ?? (key === 'headerBottom' ? value.inner : value.outer)
}

function commitModel(value: unknown): void {
  model.value = value
  emit('commit')
}

function update(patch: Partial<TableBorderStyle>): void {
  if (props.sideMode) {
    commitModel({ ...single.value, ...patch })
    return
  }
  const result = { ...borders.value }
  for (const key of editKeys.value) {
    result[key] = { ...readStyle(key), ...patch }
  }
  commitModel(result)
}

function applyPreset(
  mode: (typeof presetOptions.value)[number]['value'],
): void {
  const { inner, outer } = borders.value
  const baseColor = isVisibleColor(outer.color) ? outer.color : inner.color
  const restoredColor = isVisibleColor(baseColor) ? baseColor : fallback.color
  commitModel({
    inner: {
      ...inner,
      color: isVisibleColor(inner.color) ? inner.color : fallback.color,
    },
    mode,
    outer: {
      ...outer,
      color: mode === 'none' ? 'transparent' : restoredColor,
    },
  })
  target.value = 'all'
}
</script>

<template>
  <div
    data-component="field-borders"
    class="flex flex-col gap-3 w-full min-w-0"
    :class="bem('field-borders')"
  >
    <field-inheritance-mode
      v-if="inheritable && !sideMode"
      :inherit-label="trans('designer.elementWorkspace.inheritBorders')"
      :model-value="!model"
      @update:model-value="commitModel($event ? undefined : borders)"
    />
    <template v-if="sideMode || !inheritable || model">
      <form-block
        v-if="presets && !sideMode"
        variant="subsection"
        :title="trans('designer.tableWorkspace.borderPresets')"
      >
        <div class="flex flex-wrap items-center gap-2">
          <button
            v-for="preset in presetOptions"
            :key="preset.value"
            type="button"
            :aria-pressed="currentPreset === preset.value"
            data-part="field-borders__preset"
            class="flex items-center justify-center gap-1.5 min-h-(--td-comp-size-m) px-2 border border-edge rounded-(--td-radius-default) text-ink [font:var(--td-font-body-medium)]"
            @click="applyPreset(preset.value)"
          >
            <svg viewBox="0 0 24 24" class="size-4 shrink-0" aria-hidden="true">
              <path
                :d="preset.path"
                fill="none"
                stroke="currentColor"
                stroke-width="1.5"
                :stroke-dasharray="preset.value === 'none' ? '2 2' : undefined"
              />
            </svg>
            {{ preset.label }}
          </button>
          <div class="w-max min-w-0 max-w-full">
            <popup-layer-select
              data-part="field-borders__more-modes"
              auto-width
              :model-value="borders.mode"
              :options="modeOptions"
              :title="
                modeOptions.find((option) => option.value === borders.mode)
                  ?.label
              "
              :aria-label="trans('designer.tableWorkspace.borderMode')"
              @update:model-value="commitModel({ ...borders, mode: $event })"
            >
              <template #valueDisplay>
                <span
                  data-part="field-borders__mode-label"
                  class="whitespace-nowrap"
                >
                  {{ trans('designer.tableWorkspace.borderMode') }}
                </span>
              </template>
            </popup-layer-select>
          </div>
        </div>
      </form-block>
      <div
        data-part="field-borders__group"
        class="flex min-w-0 gap-x-4 gap-y-2"
        :class="presets && !sideMode ? 'flex-wrap' : 'flex-col'"
      >
        <div v-if="!sideMode" data-part="settings-field-row">
          <designer-field
            v-if="!presets"
            data-field-width="medium"
            stacked
            :label="trans('designer.fieldBorders.modeTitle')"
          >
            <popup-layer-select
              :model-value="borders.mode"
              :options="modeOptions"
              :aria-label="trans('designer.fieldBorders.modeTitle')"
              @update:model-value="commitModel({ ...borders, mode: $event })"
            />
          </designer-field>
          <designer-field
            data-field-width="medium"
            stacked
            :label="trans('designer.tableWorkspace.borderTarget')"
          >
            <popup-layer-select
              :model-value="target"
              :options="targetOptions"
              :aria-label="trans('designer.tableWorkspace.borderTarget')"
              @update:model-value="target = $event as Target"
            />
          </designer-field>
        </div>
        <div data-part="settings-field-row">
          <designer-field
            data-field-width="medium"
            stacked
            :label="trans('designer.fieldBorders.styleTitle')"
          >
            <popup-layer-select
              data-control-width="medium"
              :model-value="common.style"
              :options="lineStyleOptions"
              @update:model-value="
                update({ style: $event as TableBorderStyle['style'] })
              "
            />
          </designer-field>
          <designer-field
            data-field-width="short"
            stacked
            :label="trans('designer.fieldBorders.widthTitle')"
          >
            <validated-number-field
              data-control-width="short"
              :model-value="common.width"
              theme="normal"
              :min="0.05"
              :max="3"
              :step="0.05"
              :suffix="trans('elements.tableElement.distanceUnit')"
              @update:model-value="
                update({ width: Number($event) || fallback.width })
              "
              @blur="emit('commit')"
            />
          </designer-field>
          <designer-field
            data-field-width="medium"
            stacked
            :label="trans('designer.fieldBorders.colorTitle')"
          >
            <field-color
              :model-value="common.color"
              :mixed="common.color === undefined"
              :reset-value="fallback.color"
              allow-none
              @update:model-value="update({ color: String($event) })"
              @commit="emit('commit')"
            />
          </designer-field>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
[data-part='field-borders__preset']:hover {
  background: var(--color-navigation-hover);
}
[data-part='field-borders__preset'][aria-pressed='true'] {
  background: var(--color-accent-soft);
  border-color: var(--color-selection-border);
  color: var(--color-brand-ink);
}
[data-part='field-borders__preset']:focus-visible {
  outline: 2px solid var(--color-focus-border);
  outline-offset: 1px;
}
[data-part='settings-field-row'] > [data-component='designer-field'] {
  margin: 0;
}
</style>
