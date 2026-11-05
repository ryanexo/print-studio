<script setup lang="ts">
import { computed, ref } from 'vue'

import type { Point } from '@/core/geometry'
import type { ElementNode, InspectorField } from '@/core/types'

import { containsExpression } from '@/core/data-context'
import {
  isPointNode,
  pointsDirectionDeg,
  pointsNodePatch,
  pointsSpanLength,
  scalePointsAboutAnchor,
  segmentEndpointAtAngle,
  segmentEndpointAtLength,
  translatePoints,
} from '@/core/geometry'
import { round } from '@/core/units'
import { useEditorContext } from '@/designer/context/editor-context'
import { trans } from '@/locales/runtime'

import Icon from '../../ui/icon.vue'
import BindingPicker from '../binding/binding-picker.vue'
import FieldBoolean from '../fields/field-boolean.vue'
import FieldColor from '../fields/field-color.vue'
import FieldImage from '../fields/field-image.vue'
import FieldNumber from '../fields/field-number.vue'
import FieldSelect from '../fields/field-select.vue'
import FieldString from '../fields/field-string.vue'
import FieldTable from '../fields/field-table.vue'

const props = defineProps<{
  field: InspectorField
  node: ElementNode
}>()

const emit = defineEmits<{
  commit: []
}>()

const store = useEditorContext().store()
const pickerOpen = ref(false)

const fieldVisible = computed(function () {
  if (props.field.showIf) {
    return props.field.showIf(props.node.props)
  }
  return true
})

/** 表格行绑定存在 node.bindings.rows，其余绑定以内嵌表达式形式写在字符串属性里 */
const isBound = computed(function () {
  if (
    props.field.type === 'table' &&
    (props.field.tableMode ?? 'rows') === 'rows'
  ) {
    return Boolean(props.node.bindings?.rows)
  }
  return containsExpression(props.node.props[props.field.key])
})

const currentBindingPath = computed(function () {
  if (
    props.field.type === 'table' &&
    (props.field.tableMode ?? 'rows') === 'rows'
  ) {
    return props.node.bindings?.rows ?? ''
  }
  const value = props.node.props[props.field.key]
  if (typeof value === 'string') {
    const match = value.match(/\{\{\s*([^{}]+?)\s*\}\}/)
    if (match) {
      return match[1].split('|')[0].trim()
    }
  }
  return ''
})

/** 内容类属性（文本 / 编码内容）：绑定表达式可以追加到现有内容，而非覆盖 */
const isContentField = computed(function () {
  return props.field.type === 'string' || props.field.type === 'textarea'
})

const contentFieldValue = computed(function () {
  const value = props.node.props[props.field.key]
  return typeof value === 'string' ? value : ''
})

/** 应用绑定：结构化写 bindings.rows；内容类属性按「追加 / 替换」写入 {{ 路径 }} 表达式 */
function applyBinding(
  path: string,
  mode: 'append' | 'replace' = 'replace',
): void {
  pickerOpen.value = false
  if (
    props.field.type === 'table' &&
    (props.field.tableMode ?? 'rows') === 'rows'
  ) {
    store.element.update(
      props.node.id,
      {
        bindings: { ...props.node.bindings, rows: path },
      },
      { transient: true },
    )
    emit('commit')
    return
  }
  const current = props.node.props[props.field.key]
  const currentText = typeof current === 'string' ? current : ''
  if (mode === 'append' && currentText) {
    store.element.updateProps(
      props.node.id,
      {
        [props.field.key]: `${currentText}{{ ${path} }}`,
      },
      { transient: true },
    )
  } else {
    store.element.updateProps(
      props.node.id,
      {
        [props.field.key]: `{{ ${path} }}`,
      },
      { transient: true },
    )
  }
  emit('commit')
}

/**
 * ElementNode 顶层公共字段（变换属性）直接读写节点，其余读写 props。
 * 点驱动元素（node.points）：x/y/width/height 是顶点的派生包围盒，
 * 数值编辑统一经 writePoints 同步顶点，保持几何不变式。
 */
const TRANSFORM_KEYS = new Set([
  'height',
  'name',
  'opacity',
  'rotation',
  'width',
  'x',
  'y',
])

/** 点驱动元素统一写回：points 与派生包围盒、rotation 一起更新 */
function writePoints(points: Point[]): void {
  store.element.update(props.node.id, pointsNodePatch(props.node, points), {
    transient: true,
  })
}

function updateTableProps(value: Record<string, unknown>): void {
  store.element.updateProps(props.node.id, value, { transient: true })
}

/** 替换点集末点（长度 / 旋转录入共用：首点与其余顶点保持不动） */
function withLastPoint(points: Point[], last: Point): Point[] {
  return [...points.slice(0, -1), last]
}

/**
 * 点驱动元素改包围盒几何时同步顶点：x/y 平移、高度以左上角为锚缩放；
 * 宽度字段编辑线长（首点与方向不动）、旋转字段编辑首末点方向角
 * （首点与长度不动）——包围盒宽高对线条是派生值，直接录入会造成歧义，
 * 字段伪装见 transform-fields.ts。
 */
function applyTransformValue(key: string, value: number): void {
  const node = props.node
  if (!isPointNode(node)) {
    store.element.update(node.id, { [key]: value }, { transient: true })
    return
  }
  const points = node.points
  if (key === 'x' || key === 'y') {
    const delta = key === 'x' ? value - node.x : value - node.y
    writePoints(
      translatePoints(points, key === 'x' ? delta : 0, key === 'y' ? delta : 0),
    )
    return
  }
  if (key === 'width') {
    writePoints(
      withLastPoint(
        points,
        segmentEndpointAtLength(points[0], points[points.length - 1], value),
      ),
    )
    return
  }
  if (key === 'rotation') {
    writePoints(
      withLastPoint(
        points,
        segmentEndpointAtAngle(points[0], points[points.length - 1], value),
      ),
    )
    return
  }
  if (key === 'height') {
    const anchor = { x: node.x, y: node.y }
    const sy = node.height > 0 ? value / node.height : 1
    writePoints(scalePointsAboutAnchor(points, anchor, 1, sy))
    return
  }
  store.element.update(node.id, { [key]: value }, { transient: true })
}

/**
 * 属性面板是 Schema 驱动的：字段类型在编译期未知，绑定值以 any 中转，
 * 由各字段组件的 defineModel 声明承接具体类型。
 */
const boundValue = computed<any>({
  get() {
    const node = props.node
    if (TRANSFORM_KEYS.has(props.field.key)) {
      if (isPointNode(node)) {
        // 点驱动元素：宽度字段读线长、旋转字段读首末点方向角
        //（节点上的 width 是包围盒派生值、rotation 恒为 0，直接读会失真）
        if (props.field.key === 'width') {
          return round(pointsSpanLength(node.points))
        }
        if (props.field.key === 'rotation') {
          return round(pointsDirectionDeg(node.points))
        }
      }
      return node[props.field.key as keyof ElementNode]
    }
    return node.props[props.field.key]
  },
  set(value) {
    if (TRANSFORM_KEYS.has(props.field.key)) {
      if (typeof value === 'number') {
        applyTransformValue(props.field.key, value)
        return
      }
      store.element.update(
        props.node.id,
        { [props.field.key]: value },
        { transient: true },
      )
      return
    }
    store.element.updateProps(
      props.node.id,
      { [props.field.key]: value },
      { transient: true },
    )
  },
})
</script>

<template>
  <div v-if="fieldVisible" class="flex items-start gap-2 py-0.5">
    <label
      class="w-[68px] shrink-0 pt-1 text-right text-[11px] leading-5 text-ink-dim"
    >
      {{ field.label }}
    </label>
    <div class="flex min-w-0 flex-1 items-start gap-1">
      <div class="min-w-0 flex-1">
        <field-number
          v-if="field.type === 'number'"
          v-model="boundValue"
          :min="field.min"
          :max="field.max"
          :step="field.step"
          :unit="field.unit"
          @commit="$emit('commit')"
        />
        <field-string
          v-else-if="field.type === 'string'"
          v-model="boundValue"
          :placeholder="field.placeholder"
          @commit="$emit('commit')"
        />
        <field-string
          v-else-if="field.type === 'textarea'"
          v-model="boundValue"
          multiline
          :rows="3"
          :placeholder="field.placeholder"
          @commit="$emit('commit')"
        />
        <field-select
          v-else-if="field.type === 'select'"
          v-model="boundValue"
          :options="field.options ?? []"
          @commit="$emit('commit')"
        />
        <field-color
          v-else-if="field.type === 'color'"
          v-model="boundValue"
          allow-none
          @commit="$emit('commit')"
        />
        <field-boolean
          v-else-if="field.type === 'boolean'"
          v-model="boundValue"
          @commit="$emit('commit')"
        />
        <field-image
          v-else-if="field.type === 'image'"
          v-model="boundValue"
          @commit="$emit('commit')"
        />
        <field-table
          v-else-if="field.type === 'table'"
          :props-object="node.props"
          :table-mode="field.tableMode ?? 'rows'"
          :rows-bound="Boolean(node.bindings?.rows)"
          @update:props-object="updateTableProps"
          @commit="$emit('commit')"
        />
        <p
          v-if="isBound && currentBindingPath"
          class="mt-0.5 truncate font-mono text-[10px] leading-4 text-accent/90"
          :title="currentBindingPath"
        >
          {{
            field.type === 'table' && (field.tableMode ?? 'rows') === 'rows'
              ? trans('designer.inspectorField.rowBindingHint', {
                  bindingPath: currentBindingPath,
                })
              : currentBindingPath
          }}
        </p>
        <p
          v-if="field.help"
          class="mt-0.5 text-[10px] leading-4 text-ink-dim/70"
        >
          {{ field.help }}
        </p>
      </div>
      <button
        v-if="field.bindable"
        type="button"
        class="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-sm hover:bg-panel-3"
        :class="isBound ? 'text-accent' : 'text-ink-dim hover:text-ink'"
        :title="
          isBound
            ? trans('designer.inspectorField.boundFieldTitle', {
                bindingPath: currentBindingPath,
              })
            : trans('designer.inspectorField.bindFieldTitle')
        "
        @click="pickerOpen = true"
      >
        <icon name="link" class="h-3.5 w-3.5" />
      </button>
    </div>
  </div>

  <binding-picker
    v-if="pickerOpen"
    :sources="store.dataSource.list"
    :mode="field.type === 'table' ? 'collection' : 'field'"
    :initial-path="currentBindingPath"
    :title="
      trans('designer.inspectorField.bindingPickerTitle', {
        fieldLabel: field.label,
      })
    "
    :appendable="isContentField"
    :current-content="contentFieldValue"
    @apply="applyBinding"
    @close="pickerOpen = false"
  />
</template>
