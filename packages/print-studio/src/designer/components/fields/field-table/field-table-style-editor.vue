<script setup lang="ts">
import type { TableCellOverride } from '../../../../elements/table/table-style'

import { usePopupLayer } from '../../../../components/popup-layer/use-popup-layer'
import { useClassPrefix } from '../../../../composables/use-class-prefix'
import { FONT_FAMILIES } from '../../../../core/render/text-layout'
import {
  horizontalAlignOptions,
  verticalAlignOptions,
} from '../../../../elements/shared/alignment-options'
import { FONT_SIZE_PRESETS } from '../../../../elements/shared/font-size-presets'
import { trans } from '../../../../locales/runtime'
import DesignerFieldGroup from '../../forms/designer-field-group.vue'
import DesignerField from '../../forms/designer-field.vue'
import IconChoiceField from '../../forms/icon-choice-field.vue'
import ValidatedNumberField from '../../forms/validated-number-field.vue'
import FieldBoolean from '../field-boolean.vue'
import FieldColor from '../field-color.vue'
import FieldInheritanceMode from '../field-inheritance-mode.vue'

const bem = useClassPrefix()
defineProps<{
  appearance: TableCellOverride
  inherited: boolean
  inheritLabel: string
  insideCard?: boolean
  label: string
}>()
const emit = defineEmits<{
  patch: [value: TableCellOverride]
  'update:inherited': [value: boolean]
}>()
const { onVisibleChange, popupProps } = usePopupLayer({}, 'popup')

function update(patch: TableCellOverride): void {
  emit('patch', patch)
}
</script>

<template>
  <designer-field-group
    :class="bem('table-style-editor')"
    :label="label"
    :variant="insideCard ? 'bare' : 'inset'"
  >
    <!-- 列子页可即时退出，使用不依赖延迟测量高亮滑块的按钮样式。 -->
    <field-inheritance-mode
      variant="outline"
      :model-value="inherited"
      :inherit-label="inheritLabel"
      @update:model-value="emit('update:inherited', $event)"
    />
    <div
      v-if="!inherited"
      data-test-part="table-style-editor__grid"
      class="mt-3 flex flex-col gap-2"
      :class="bem('table-style-editor__grid')"
    >
      <designer-field :label="trans('designer.fieldTable.backgroundTitle')">
        <field-color
          :model-value="appearance.background"
          :mixed="appearance.background === undefined"
          @update:model-value="update({ background: String($event) })"
        />
      </designer-field>
      <designer-field :label="trans('elements.tableElement.textColorLabel')">
        <field-color
          :model-value="appearance.color"
          :mixed="appearance.color === undefined"
          @update:model-value="update({ color: String($event) })"
        />
      </designer-field>
      <designer-field :label="trans('elements.tableElement.fontFamilyLabel')">
        <t-select
          data-control-width="long"
          :model-value="appearance.fontFamily"
          :options="FONT_FAMILIES"
          :popup-props="popupProps"
          @popup-visible-change="onVisibleChange"
          @update:model-value="update({ fontFamily: String($event) })"
        />
      </designer-field>
      <designer-field :label="trans('elements.tableElement.fontSizeLabel')">
        <validated-number-field
          data-control-width="short"
          :model-value="appearance.fontSize"
          :aria-label="trans('elements.tableElement.fontSizeLabel')"
          :presets="FONT_SIZE_PRESETS"
          :min="4"
          :max="60"
          :step="0.5"
          :suffix="trans('elements.tableElement.fontSizeUnit')"
          theme="normal"
          @update:model-value="update({ fontSize: Number($event) })"
        />
      </designer-field>
      <designer-field :label="trans('designer.fieldTable.alignTitle')">
        <icon-choice-field
          :label="trans('designer.fieldTable.alignTitle')"
          :model-value="appearance.align"
          :options="horizontalAlignOptions()"
          @update:model-value="
            update({ align: String($event) as TableCellOverride['align'] })
          "
        />
      </designer-field>
      <designer-field :label="trans('designer.fieldTable.vAlignTitle')">
        <icon-choice-field
          :label="trans('designer.fieldTable.vAlignTitle')"
          :model-value="appearance.vAlign"
          :options="verticalAlignOptions()"
          @update:model-value="
            update({ vAlign: String($event) as TableCellOverride['vAlign'] })
          "
        />
      </designer-field>
      <designer-field :label="trans('elements.tableElement.cellPaddingLabel')">
        <validated-number-field
          data-control-width="short"
          :model-value="appearance.paddingMm"
          :min="0"
          :max="10"
          :step="0.5"
          :suffix="trans('elements.tableElement.distanceUnit')"
          theme="normal"
          @update:model-value="update({ paddingMm: Number($event) })"
        />
      </designer-field>
      <designer-field :label="trans('elements.tableElement.headerBoldLabel')">
        <field-boolean
          :model-value="appearance.bold"
          :mixed="appearance.bold === undefined"
          @update:model-value="update({ bold: Boolean($event) })"
        />
      </designer-field>
      <designer-field :label="trans('elements.tableElement.headerWrapLabel')">
        <field-boolean
          :model-value="appearance.wrap"
          :mixed="appearance.wrap === undefined"
          @update:model-value="update({ wrap: Boolean($event) })"
        />
      </designer-field>
    </div>
    <slot v-if="!inherited" />
  </designer-field-group>
</template>
