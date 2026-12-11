<script setup lang="ts">
/** 工作区的紧凑变换表单；宽高比例锁定只影响当前编辑会话。 */
import { computed } from 'vue'

import type { ElementNode, InspectorField } from '../../../core/types'

import { findElement } from '../../../core/document-model'
import { constrainElementSize } from '../../../core/element-transform'
import { getPageContentRect } from '../../../core/page-layout'
import { trans } from '../../../locales/runtime'
import { useEditorContext } from '../../context/editor-context'
import DesignerField from '../forms/designer-field.vue'
import InspectorFieldPanel from '../panels/inspector-field.vue'
import Icon from '../ui/icon.vue'

const props = defineProps<{ fields: InspectorField[]; node: ElementNode }>()
const ctx = useEditorContext()
const store = ctx.store()
const ratio = defineModel<number>()
const content = computed(() => {
  const page = findElement(store.document.data, props.node.id)?.page
  return page ? getPageContentRect(page) : undefined
})
const fields = computed(() =>
  props.fields
    .filter((field) => field.key !== 'opacity')
    .map((field) => {
      const key = field.key
      if (!field.value || (key !== 'width' && key !== 'height')) {
        return { ...field, stacked: true }
      }
      return {
        ...field,
        stacked: true,
        value: {
          ...field.value,
          set(node: ElementNode, value: unknown) {
            if (ratio.value && typeof value === 'number' && value > 0) {
              return sizePatch(node, key, value, ratio.value)
            }
            return field.value?.set(node, value) ?? {}
          },
        },
      }
    }),
)
const controlRows = computed(() => {
  const layout = [
    { fields: ['x', 'y'], key: 'position' },
    { fields: ['width', 'height'], key: 'size' },
    { fields: ['rotation'], key: 'appearance' },
  ]
  const known = new Set(layout.flatMap((row) => row.fields))
  return [
    ...layout.map((row) => {
      return {
        fields: row.fields.flatMap((key) =>
          fields.value.filter((field) => field.key === key),
        ),
        key: row.key,
      }
    }),
    ...fields.value
      .filter((field) => !known.has(field.key))
      .map((field) => {
        return { fields: [field], key: field.key }
      }),
  ]
})
const opacity = computed(() => Math.round(props.node.opacity * 100))

function sizePatch(
  node: ElementNode,
  key: 'height' | 'width',
  value: number,
  lockedRatio: number,
): Partial<ElementNode> {
  const width = key === 'width' ? value : value * lockedRatio
  const height = width / lockedRatio
  const limited = constrainElementSize(node, { height, width }, ctx.elements)
  const scale = Math.max(
    1,
    (limited.width ?? width) / width,
    (limited.height ?? height) / height,
  )
  return { height: height * scale, width: width * scale }
}

function toggleRatio(): void {
  ratio.value = ratio.value ? undefined : props.node.width / props.node.height
}

function fitWidth(): void {
  if (!content.value) {
    return
  }
  const { width, x } = content.value
  const patch = ratio.value
    ? sizePatch(props.node, 'width', width, ratio.value)
    : { width }
  store.element.update(props.node.id, { ...patch, x })
}

function updateOpacity(event: Event): void {
  if (event.target instanceof HTMLInputElement) {
    store.element.update(
      props.node.id,
      { opacity: event.target.valueAsNumber / 100 },
      { transient: true },
    )
  }
}
</script>

<template>
  <div data-component="workspace-transform" class="flex flex-col gap-3 min-w-0">
    <div
      v-for="row in controlRows"
      :key="row.key"
      data-part="settings-field-row"
      :data-transform-row="row.key"
    >
      <div
        v-if="row.key === 'size' && row.fields.length === 2"
        data-part="workspace-transform__dimension-pair"
      >
        <div data-field-width="short">
          <inspector-field-panel
            :field="row.fields[0]"
            :node="node"
            @commit="store.history.commit()"
          />
        </div>
        <t-button
          data-part="workspace-transform__ratio"
          shape="square"
          size="medium"
          variant="outline"
          :aria-pressed="!!ratio"
          :aria-label="trans('designer.elementWorkspace.lockRatio')"
          :title="trans('designer.elementWorkspace.lockRatio')"
          :theme="ratio ? 'primary' : 'default'"
          @click="toggleRatio"
        >
          <template #icon><icon :name="ratio ? 'lock' : 'unlock'" /></template>
        </t-button>
        <div data-field-width="short">
          <inspector-field-panel
            :field="row.fields[1]"
            :node="node"
            @commit="store.history.commit()"
          />
        </div>
      </div>
      <template v-else>
        <div
          v-for="field in row.fields"
          :key="field.key"
          data-field-width="short"
        >
          <inspector-field-panel
            :field="field"
            :node="node"
            @commit="store.history.commit()"
          />
        </div>
      </template>
      <t-button
        v-if="row.key === 'size' && content"
        size="medium"
        variant="outline"
        :title="trans('designer.elementWorkspace.fitWidthHint')"
        @click="fitWidth"
      >
        {{
          trans('designer.elementWorkspace.fitWidth', {
            width: Number(content.width.toFixed(2)),
          })
        }}
      </t-button>
      <designer-field
        v-if="row.key === 'appearance'"
        :label="trans('designer.transformFields.opacityLabel')"
        stacked
        data-field-width="long"
      >
        <div
          data-part="settings-workspace__range"
          class="flex min-h-(--td-comp-size-m) min-w-0 max-w-(--designer-control-width-text) items-center gap-3"
        >
          <input
            class="min-w-0 flex-1 accent-accent"
            type="range"
            :aria-label="trans('designer.transformFields.opacityLabel')"
            :aria-valuetext="`${opacity}%`"
            min="20"
            max="100"
            step="1"
            :value="opacity"
            @input="updateOpacity"
            @change="store.history.commit()"
          />
          <output
            class="min-w-9 flex-none text-right tabular-nums text-brand-ink"
          >
            {{ opacity }}%
          </output>
        </div>
      </designer-field>
    </div>
  </div>
</template>

<style scoped>
[data-component='workspace-transform'] [data-part='settings-field-row'] {
  align-items: flex-start;
  margin-block-start: 0;
}
[data-component='workspace-transform'] [data-transform-row='size'] {
  align-items: flex-end;
}
[data-part='workspace-transform__dimension-pair'] {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: end;
  gap: calc(var(--spacing) * 2);
  inline-size: min(
    100%,
    calc(
      var(--designer-control-width-short) * 2 + var(--td-comp-size-m) +
        var(--spacing) * 4
    )
  );
}
[data-component='workspace-transform']
  :deep([data-component='designer-field']) {
  margin-block-end: 0;
}
</style>
