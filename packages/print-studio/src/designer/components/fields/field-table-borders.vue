<script setup lang="ts">
import { computed } from 'vue'

import type {
  TableBorders,
  TableBorderStyle,
} from '../../../elements/table/table-style'

import { PopupLayerSelect } from '../../../components/popup-layer/popup-layer-select'
import { useClassPrefix } from '../../../composables/use-class-prefix'
import { isPlainObject } from '../../../core/data-context'
import { defaultTableBorderStyle } from '../../../elements/table/table-style'
import { trans } from '../../../locales/runtime'
import { useInspectorLayout } from '../../context/inspector-layout'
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
  /** 单边模式：只编辑一个 TableBorderStyle 对象 */
  sideMode?: string
}>()

const emit = defineEmits<{
  commit: []
}>()

const model = defineModel<unknown>()
const layout = useInspectorLayout()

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
    { label: trans('designer.fieldBorders.modeNoneOption'), value: 'none' },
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

const sideEntries = computed(() => {
  return [
    {
      key: 'top' as const,
      label: trans('elements.tableElement.topAlignOption'),
    },
    {
      key: 'bottom' as const,
      label: trans('elements.tableElement.bottomAlignOption'),
    },
    {
      key: 'left' as const,
      label: trans('designer.fieldTable.leftAlignOption'),
    },
    {
      key: 'right' as const,
      label: trans('designer.fieldTable.rightAlignOption'),
    },
  ]
})

function commitModel(value: unknown): void {
  model.value = value
  emit('commit')
}

function updateSingle(patch: Partial<TableBorderStyle>): void {
  commitModel({ ...single.value, ...patch })
}

function updateBorders(patch: Partial<TableBorders>): void {
  commitModel({ ...borders.value, ...patch })
}

function updateSide(
  key: 'bottom' | 'left' | 'right' | 'top',
  patch: Partial<TableBorderStyle>,
): void {
  const current = borders.value[key] ?? borders.value.outer
  commitModel({ ...borders.value, [key]: { ...current, ...patch } })
}
</script>

<template>
  <!-- 单边模式（如表头底部边框）：仅 颜色 / 粗细 / 线型 -->
  <div
    v-if="sideMode"
    class="flex flex-col gap-2 w-full min-w-0"
    :class="[bem('field-borders--single'), bem('field-borders')]"
  >
    <designer-field
      data-part="field-borders__row"
      :class="bem('field-borders__row')"
      :label="trans('designer.fieldBorders.colorTitle')"
    >
      <field-color
        :model-value="single.color"
        :reset-value="fallback.color"
        allow-none
        @update:model-value="updateSingle({ color: String($event) })"
        @commit="emit('commit')"
      />
    </designer-field>
    <designer-field
      data-part="field-borders__row"
      :class="bem('field-borders__row')"
      :label="trans('designer.fieldBorders.widthTitle')"
    >
      <validated-number-field
        data-control-width="short"
        :model-value="single.width"
        theme="normal"
        :min="0.05"
        :max="3"
        :step="0.05"
        :suffix="trans('elements.tableElement.distanceUnit')"
        @update:model-value="updateSingle({ width: Number($event) || 0.2 })"
        @blur="emit('commit')"
      />
    </designer-field>
    <designer-field
      data-part="field-borders__row"
      :class="bem('field-borders__row')"
      :label="trans('designer.fieldBorders.styleTitle')"
    >
      <popup-layer-select
        data-control-width="medium"
        :model-value="single.style"
        :options="lineStyleOptions"
        @update:model-value="
          updateSingle({ style: String($event) as TableBorderStyle['style'] })
        "
        @change="emit('commit')"
      />
    </designer-field>
  </div>

  <!-- 完整模式：模式 + 外框 + 内线 + 四边独立 -->
  <div
    v-else
    data-component="field-borders"
    :data-layout="layout"
    class="flex flex-col gap-2 w-full min-w-0"
    :class="[
      bem('field-borders'),
      { [bem('field-borders--wide')]: layout === 'wide' },
    ]"
  >
    <field-inheritance-mode
      v-if="inheritable"
      data-component="field-borders__inherit"
      :class="bem('field-borders__inherit')"
      :inherit-label="trans('designer.elementWorkspace.inheritBorders')"
      :model-value="!model"
      @update:model-value="commitModel($event ? undefined : borders)"
    />
    <template v-if="!inheritable || model">
      <designer-field
        data-part="field-borders__row"
        :class="bem('field-borders__row')"
        :label="trans('designer.fieldBorders.modeTitle')"
      >
        <popup-layer-select
          data-control-width="medium"
          :model-value="borders.mode"
          :options="modeOptions"
          @update:model-value="
            updateBorders({ mode: String($event) as TableBorders['mode'] })
          "
          @change="emit('commit')"
        />
      </designer-field>
      <form-block
        data-part="field-borders__group"
        :class="bem('field-borders__group')"
        :title="trans('designer.fieldBorders.outerSection')"
      >
        <designer-field
          data-part="field-borders__row"
          :class="bem('field-borders__row')"
          :label="trans('designer.fieldBorders.colorTitle')"
        >
          <field-color
            :model-value="borders.outer.color"
            :reset-value="fallback.color"
            @update:model-value="
              updateBorders({
                outer: { ...borders.outer, color: String($event) },
              })
            "
            @commit="emit('commit')"
          />
        </designer-field>
        <designer-field
          data-part="field-borders__row"
          :class="bem('field-borders__row')"
          :label="trans('designer.fieldBorders.widthTitle')"
        >
          <validated-number-field
            data-control-width="short"
            :model-value="borders.outer.width"
            theme="normal"
            :min="0.05"
            :max="3"
            :step="0.05"
            :suffix="trans('elements.tableElement.distanceUnit')"
            @update:model-value="
              updateBorders({
                outer: { ...borders.outer, width: Number($event) || 0.2 },
              })
            "
            @blur="emit('commit')"
          />
        </designer-field>
        <designer-field
          data-part="field-borders__row"
          :class="bem('field-borders__row')"
          :label="trans('designer.fieldBorders.styleTitle')"
        >
          <popup-layer-select
            data-control-width="medium"
            :model-value="borders.outer.style"
            :options="lineStyleOptions"
            @update:model-value="
              updateBorders({
                outer: {
                  ...borders.outer,
                  style: String($event) as TableBorderStyle['style'],
                },
              })
            "
            @change="emit('commit')"
          />
        </designer-field>
      </form-block>
      <form-block
        data-part="field-borders__group"
        :class="bem('field-borders__group')"
        :title="trans('designer.fieldBorders.innerSection')"
      >
        <designer-field
          data-part="field-borders__row"
          :class="bem('field-borders__row')"
          :label="trans('designer.fieldBorders.colorTitle')"
        >
          <field-color
            :model-value="borders.inner.color"
            :reset-value="fallback.color"
            allow-none
            @update:model-value="
              updateBorders({
                inner: { ...borders.inner, color: String($event) },
              })
            "
            @commit="emit('commit')"
          />
        </designer-field>
        <designer-field
          data-part="field-borders__row"
          :class="bem('field-borders__row')"
          :label="trans('designer.fieldBorders.widthTitle')"
        >
          <validated-number-field
            data-control-width="short"
            :model-value="borders.inner.width"
            theme="normal"
            :min="0.05"
            :max="3"
            :step="0.05"
            :suffix="trans('elements.tableElement.distanceUnit')"
            @update:model-value="
              updateBorders({
                inner: { ...borders.inner, width: Number($event) || 0.2 },
              })
            "
            @blur="emit('commit')"
          />
        </designer-field>
        <designer-field
          data-part="field-borders__row"
          :class="bem('field-borders__row')"
          :label="trans('designer.fieldBorders.styleTitle')"
        >
          <popup-layer-select
            data-control-width="medium"
            :model-value="borders.inner.style"
            :options="lineStyleOptions"
            @update:model-value="
              updateBorders({
                inner: {
                  ...borders.inner,
                  style: String($event) as TableBorderStyle['style'],
                },
              })
            "
            @change="emit('commit')"
          />
        </designer-field>
      </form-block>
      <form-block
        v-for="side in sideEntries"
        :key="side.key"
        data-part="field-borders__group"
        :class="bem('field-borders__group')"
        :title="side.label"
      >
        <designer-field
          data-part="field-borders__row"
          :class="bem('field-borders__row')"
          :label="trans('designer.fieldBorders.colorTitle')"
        >
          <field-color
            :model-value="borders[side.key]?.color ?? borders.outer.color"
            :reset-value="borders.outer.color"
            allow-none
            @update:model-value="
              updateSide(side.key, { color: String($event) })
            "
            @commit="emit('commit')"
          />
        </designer-field>
        <designer-field
          data-part="field-borders__row"
          :class="bem('field-borders__row')"
          :label="trans('designer.fieldBorders.widthTitle')"
        >
          <validated-number-field
            data-control-width="short"
            :model-value="borders[side.key]?.width ?? borders.outer.width"
            theme="normal"
            :min="0.05"
            :max="3"
            :step="0.05"
            :suffix="trans('elements.tableElement.distanceUnit')"
            @update:model-value="
              updateSide(side.key, { width: Number($event) || 0.2 })
            "
            @blur="emit('commit')"
          />
        </designer-field>
        <designer-field
          data-part="field-borders__row"
          :class="bem('field-borders__row')"
          :label="trans('designer.fieldBorders.styleTitle')"
        >
          <popup-layer-select
            data-control-width="medium"
            :model-value="borders[side.key]?.style ?? borders.outer.style"
            :options="lineStyleOptions"
            @update:model-value="
              updateSide(side.key, {
                style: String($event) as TableBorderStyle['style'],
              })
            "
            @change="emit('commit')"
          />
        </designer-field>
      </form-block>
    </template>
  </div>
</template>

<style scoped>
[data-part='field-borders__row'] {
  margin-bottom: 0;
}
[data-component='field-borders__inherit'] {
  margin-bottom: 0;
}
[data-part='field-borders__group'] {
  min-width: 0;
}
[data-part='field-borders__group']
  :deep([data-component='form-block__content']) {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
[data-component='field-borders'][data-layout='wide'] {
  display: grid;
  grid-template-columns: repeat(
    auto-fit,
    minmax(min(100%, max(254px, 40%)), 1fr)
  );
  align-items: start;
  gap: 12px;
}
[data-component='field-borders'][data-layout='wide']
  > [data-part='field-borders__row'],
[data-component='field-borders'][data-layout='wide']
  > [data-component='field-borders__inherit'] {
  grid-column: 1 / -1;
}
</style>
