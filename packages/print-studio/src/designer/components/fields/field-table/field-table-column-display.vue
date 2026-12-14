<script setup lang="ts">
import { computed } from 'vue'

import type { TableMediaDisplay } from '../../../../elements/table/table-style'

import { usePopupLayer } from '../../../../components/popup-layer/use-popup-layer'
import {
  mediaHeightMm,
  minModuleMm,
} from '../../../../elements/table/table-style'
import { trans } from '../../../../locales/runtime'
import { useEditorContext } from '../../../context/editor-context'
import DesignerField from '../../forms/designer-field.vue'
import ValidatedNumberField from '../../forms/validated-number-field.vue'
import FormBlock from '../../ui/form-block.vue'
import Icon from '../../ui/icon.vue'
import FieldColor from '../field-color.vue'
import FieldImage from '../field-image.vue'
import { heightLabels, mediaPageTitle, mediaSections } from './media-sections'

const props = defineProps<{
  display?: TableMediaDisplay
  view?: 'detail' | 'picker' | 'quick'
}>()
const emit = defineEmits<{ change: [display?: TableMediaDisplay]; open: [] }>()
const { onVisibleChange, popupProps } = usePopupLayer({}, 'popup')
const ctx = useEditorContext()
const definition = computed(
  () => props.display && ctx.elements.get(props.display.type),
)
const appearance = computed<Record<string, unknown>>(() => {
  return { ...definition.value?.createProps(), ...props.display }
})
const sections = computed(() =>
  props.display ? mediaSections(ctx.elements, props.display) : [],
)
const modes = computed(() => [
  { label: trans('elements.textElement.textSection'), value: 'text' },
  { label: trans('elements.imageElement.imageSection'), value: 'image' },
  { label: trans('elements.qrcodeElement.qrCodeSection'), value: 'qrcode' },
  { label: trans('elements.barcodeElement.barcodeSection'), value: 'barcode' },
])

function setMode(value: unknown): void {
  if (value === 'image' || value === 'barcode' || value === 'qrcode') {
    emit('change', { heightMm: props.display?.heightMm, type: value })
  } else {
    emit('change')
  }
}

function update(patch: Partial<TableMediaDisplay>): void {
  if (props.display) {
    emit('change', { ...props.display, ...patch })
  }
}
</script>

<template>
  <designer-field
    v-if="view !== 'detail'"
    control-width="long"
    :stacked="view === 'quick'"
    :label="trans('designer.fieldTable.displayMode')"
  >
    <t-select
      data-control-width="long"
      :model-value="display?.type ?? 'text'"
      :options="modes"
      :popup-props="popupProps"
      @popup-visible-change="onVisibleChange"
      @update:model-value="setMode"
    />
    <template v-if="view === 'quick' && display" #actions>
      <t-button
        data-part="open-media"
        variant="text"
        shape="square"
        :aria-label="trans('designer.tableStructure.appearance')"
        :title="trans('designer.tableStructure.appearance')"
        @click="emit('open')"
      >
        <icon name="sliders" class="h-3.5 w-3.5" />
      </t-button>
    </template>
  </designer-field>
  <designer-field
    v-if="view === 'picker' && display"
    :label="trans('designer.tableStructure.appearance')"
    control-width="text"
  >
    <t-button
      data-part="open-media"
      class="w-fit justify-self-start"
      variant="outline"
      @click="emit('open')"
    >
      <span class="inline-flex items-center gap-1">
        {{
          trans('designer.tableStructure.mediaSummary', {
            name: mediaPageTitle(ctx.elements, display),
            size: mediaHeightMm(display),
          })
        }}
        <icon name="chevron-right" class="h-3.5 w-3.5" />
      </span>
    </t-button>
  </designer-field>
  <template v-if="display && (view === 'detail' || !view)">
    <form-block
      :title="trans('designer.tableStructure.mediaSize')"
      :variant="view === 'detail' ? 'card' : 'section'"
    >
      <designer-field
        v-if="display?.type === 'image'"
        data-media-field="widthMm"
        control-width="medium"
        :label="trans('designer.fieldTable.imageWidth')"
      >
        <validated-number-field
          theme="normal"
          data-control-width="full"
          allow-empty
          :aria-label="trans('designer.fieldTable.imageWidth')"
          :placeholder="trans('designer.fieldTable.autoMediaWidth')"
          :model-value="display.widthMm"
          :min="0.1"
          :step="1"
          suffix="mm"
          @change="update({ widthMm: $event })"
        />
      </designer-field>
      <designer-field
        v-if="display"
        data-media-field="heightMm"
        control-width="medium"
        :label="trans(heightLabels[display.type])"
      >
        <validated-number-field
          theme="normal"
          data-control-width="full"
          :aria-label="trans(heightLabels[display.type])"
          :model-value="mediaHeightMm(display)"
          :min="0.1"
          :step="1"
          suffix="mm"
          @change="update({ heightMm: $event })"
        />
      </designer-field>
      <designer-field
        v-if="display && display.type !== 'image'"
        data-media-field="minModuleMm"
        control-width="medium"
        :label="trans('designer.fieldTable.minModuleWidth')"
      >
        <validated-number-field
          theme="normal"
          data-control-width="full"
          :aria-label="trans('designer.fieldTable.minModuleWidth')"
          :model-value="minModuleMm(display)"
          :min="0.01"
          :step="0.01"
          suffix="mm"
          @change="update({ minModuleMm: $event })"
        />
      </designer-field>
    </form-block>
    <component
      :is="view === 'detail' || !section.optional ? FormBlock : 'details'"
      v-for="section in sections"
      :key="section.title"
      v-bind="
        view === 'detail' || !section.optional
          ? {
              title: section.title,
              variant: view === 'detail' ? 'card' : undefined,
            }
          : undefined
      "
    >
      <summary
        v-if="section.optional && view !== 'detail'"
        class="cursor-pointer border-y border-edge bg-panel-2 px-3 py-1.5 text-xs font-semibold"
      >
        {{ section.title }}
      </summary>
      <div :class="{ 'px-3 py-2': section.optional && view !== 'detail' }">
        <designer-field
          v-for="field in section.fields"
          :key="field.key"
          :data-media-field="field.key"
          :control-width="field.type === 'image' ? 'full' : 'medium'"
          :label="field.label"
          :help="field.help"
        >
          <validated-number-field
            v-if="field.type === 'number'"
            theme="normal"
            data-control-width="full"
            :aria-label="field.label"
            :model-value="Number(appearance[field.key])"
            :min="field.min"
            :max="field.max"
            :step="field.step"
            :integer="field.step === 1"
            :suffix="field.unit"
            @change="update({ [field.key]: $event })"
          />
          <t-select
            v-else-if="field.type === 'select'"
            :options="field.options"
            :model-value="String(appearance[field.key])"
            :popup-props="popupProps"
            @popup-visible-change="onVisibleChange"
            @update:model-value="update({ [field.key]: $event })"
          />
          <t-switch
            v-else-if="field.type === 'boolean'"
            :model-value="Boolean(appearance[field.key])"
            @update:model-value="update({ [field.key]: $event === true })"
          />
          <field-color
            v-else-if="field.type === 'color'"
            :model-value="String(appearance[field.key])"
            @update:model-value="update({ [field.key]: $event })"
          />
          <field-image
            v-else-if="field.type === 'image'"
            :model-value="String(appearance[field.key] ?? '')"
            @update:model-value="update({ [field.key]: $event })"
          />
        </designer-field>
      </div>
    </component>
  </template>
</template>
