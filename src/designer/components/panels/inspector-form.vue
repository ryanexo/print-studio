<template>
  <s-form
    v-model="values"
    :form-props="FORM_PROPS"
    :schema="schema"
    class="inspector-form"
    @update:model-value="onValuesUpdate"
  />

  <binding-picker
    v-if="pickerField"
    :appendable="pickerAppendable"
    :current-content="pickerContent"
    :initial-path="pickerInitialPath"
    :mode="pickerMode"
    :sources="store.document.dataSources ?? []"
    :title="pickerTitle"
    @apply="applyBinding"
    @close="closeBindingPicker"
  />
</template>

<script setup lang="ts">
import type { VNodeChild } from 'vue'

import { computed, h, onBeforeUnmount, ref, watch } from 'vue'

import type {
  SFormSchema,
  SFormSchemaItem,
  SFormSlotConfig,
  SFormValues,
} from '@/components/s-form/types'
import type { Point } from '@/core/geometry'
import type { ElementNode, InspectorField } from '@/core/types'

import { SForm } from '@/components/s-form'
import { containsExpression } from '@/core/data-context'
import {
  normalizeDegrees,
  pointsAabb,
  pointsDirectionDeg,
  rotatePointsAroundAabbCenter,
  scalePointsAboutAnchor,
  snapSegmentLength,
  translatePoints,
} from '@/core/geometry'
import { round } from '@/core/units'
import { useEditorStore } from '@/designer/stores/editor-store'

import Icon from '../../ui/icon.vue'
import BindingPicker from '../binding/binding-picker.vue'

/**
 * Inspector 字段的 s-form 封装：把 Schema 驱动的 InspectorField 列表
 * 编译为 s-form schema（控件经 tdesign-forms 插件注册的 *Field 系列），
 * 侧栏属性面板与元素弹窗共用本组件。
 *
 * 值语义：s-form 是受控表单，而 node.props 是画布实时渲染的唯一真值源——
 * update:modelValue 时逐键写回 node（不记历史），历史仅在控件 commit
 * （change / 失焦）时由父组件 pushHistory，与旧版 inspector-field 一致；
 * 外部变更（撤销、绑定应用）经 nodeSnapshot 差量回填进表单。
 */

const props = defineProps<{
  fields: InspectorField[]
  node: ElementNode
}>()

const emit = defineEmits<{
  commit: []
}>()

const store = useEditorStore()

const FORM_PROPS = {
  colon: false,
  labelAlign: 'right' as const,
  labelWidth: 68,
  requiredMark: false,
  showErrorMessage: false,
}

/* ---------------------------------------------------------------- */
/* node 读写（ElementNode 公共字段 vs props 键）                       */
/* ---------------------------------------------------------------- */

/** ElementNode 顶层公共字段（变换属性 + name）直接读写节点，其余读写 props */
const TRANSFORM_KEYS = new Set([
  'height',
  'name',
  'opacity',
  'rotation',
  'width',
  'x',
  'y',
])

function readNodeKey(node: ElementNode, key: string): unknown {
  if (TRANSFORM_KEYS.has(key)) {
    const points = node.points
    // 点驱动元素的 rotation 是顶点派生方向角（node.rotation 恒 0），
    // 读侧取派生值，面板展示与画布方向一致
    if (
      key === 'rotation' &&
      Array.isArray(points) &&
      points.length >= 2
    ) {
      return round(pointsDirectionDeg(points))
    }
    return node[key as keyof ElementNode]
  }
  return node.props[key]
}

function writeNodeKey(node: ElementNode, key: string, value: unknown): void {
  if (TRANSFORM_KEYS.has(key)) {
    if (typeof value === 'number') {
      applyTransformValue(node, key, value)
      return
    }
    const writable = node as unknown as Record<string, unknown>
    writable[key] = value
    return
  }
  node.props[key] = value
}

/** 顶点变更后按派生包围盒回写节点几何（保持 x/y/width/height 与 points 的不变式） */
function syncNodeAabbFromPoints(node: ElementNode, points: Point[]): void {
  const aabb = pointsAabb(points)
  node.x = round(aabb.x)
  node.y = round(aabb.y)
  node.width = round(aabb.width)
  node.height = round(aabb.height)
}

/**
 * 点驱动元素改包围盒几何时同步顶点：x/y 平移；「宽」（线条长度）沿首末方向
 * 改末点距离，斜线也精确落在录入值；旋转为绕包围盒中心整体旋转；
 * 非两点线宽高退回左上角锚缩放。
 */
function applyTransformValue(
  node: ElementNode,
  key: string,
  value: number,
): void {
  const currentPoints = node.points
  if (!Array.isArray(currentPoints) || currentPoints.length === 0) {
    const writable = node as unknown as Record<string, unknown>
    writable[key] = value
    return
  }
  if (key === 'x' || key === 'y') {
    const delta = key === 'x' ? value - node.x : value - node.y
    node.points = translatePoints(
      currentPoints,
      key === 'x' ? delta : 0,
      key === 'y' ? delta : 0,
    )
    syncNodeAabbFromPoints(node, node.points)
    return
  }
  if (key === 'rotation') {
    if (currentPoints.length >= 2) {
      const delta = normalizeDegrees(value - pointsDirectionDeg(currentPoints))
      node.points = rotatePointsAroundAabbCenter(currentPoints, delta)
      syncNodeAabbFromPoints(node, node.points)
      return
    }
    const writable = node as unknown as Record<string, unknown>
    writable[key] = value
    return
  }
  if (key === 'width' || key === 'height') {
    // 两点线：宽度即线条长度。先按当前方向把末点放到理想距离（round 到两位
    // 小数存储精度），再由 snapSegmentLength 在网格邻域内消除舍入残差；
    // snap 的搜索范围只有一格，不能替代理想落点。零长度线无方向，保持原地。
    if (key === 'width' && currentPoints.length === 2 && value > 0) {
      const [first, last] = currentPoints
      const currentLength = Math.hypot(last.x - first.x, last.y - first.y)
      const targetLast =
        currentLength > 0
          ? {
              x: round(first.x + ((last.x - first.x) / currentLength) * value),
              y: round(first.y + ((last.y - first.y) / currentLength) * value),
            }
          : last
      node.points = [first, snapSegmentLength(first, targetLast, value)]
      syncNodeAabbFromPoints(node, node.points)
      return
    }
    const anchor = { x: node.x, y: node.y }
    const scaleX = key === 'width' && node.width > 0 ? value / node.width : 1
    const scaleY = key === 'height' && node.height > 0 ? value / node.height : 1
    node.points = scalePointsAboutAnchor(currentPoints, anchor, scaleX, scaleY)
    syncNodeAabbFromPoints(node, node.points)
  }
}

/* ---------------------------------------------------------------- */
/* 值映射层：node → 表单 values 回填 / update:modelValue → node 写回    */
/* ---------------------------------------------------------------- */

/** table 字段经 propsObject 直改、不走值绑定，故不进入 values */
function isValueTracked(field: InspectorField): boolean {
  return field.type !== 'table'
}

const values = ref<SFormValues>({})

const nodeSnapshot = computed<SFormValues>(() => {
  const snapshot: SFormValues = {}
  for (const field of props.fields) {
    if (!isValueTracked(field)) {
      continue
    }
    snapshot[field.key] = readNodeKey(props.node, field.key)
  }
  return snapshot
})

/**
 * 未提交标记：onValuesUpdate 写回后由控件 commit（blur/change）清零并上抛；
 * 若 blur 因环境/交互丢失，选中切换与卸载时补发，保证历史不漏记。
 */
let pendingCommit = false

/** 选中切换：关掉悬挂的绑定弹窗、补发旧节点的未提交改动，再整表按新节点重建 */
watch(
  () => props.node,
  () => {
    pickerField.value = null
    if (pendingCommit) {
      emitCommit()
    }
    values.value = { ...nodeSnapshot.value }
  },
)

/** 节点被外部改写（撤销 / 绑定应用 / 协同）：差量回填，自身写回不触发 */
watch(
  nodeSnapshot,
  (snapshot) => {
    let changed = false
    const merged: SFormValues = { ...values.value }
    for (const [key, value] of Object.entries(snapshot)) {
      if (Object.is(merged[key], value)) {
        continue
      }
      merged[key] = value
      changed = true
    }
    if (changed) {
      values.value = merged
    }
  },
  { immediate: true },
)

function onValuesUpdate(next: SFormValues): void {
  values.value = next
  const node = props.node
  for (const field of props.fields) {
    if (!isValueTracked(field)) {
      continue
    }
    const value = next[field.key]
    if (Object.is(readNodeKey(node, field.key), value)) {
      continue
    }
    writeNodeKey(node, field.key, value)
    pendingCommit = true
  }
}

onBeforeUnmount(() => {
  if (pendingCommit) {
    emitCommit()
  }
})

/* ---------------------------------------------------------------- */
/* schema 映射：InspectorField → SFormSchemaItem（注册表式，禁类型分支） */
/* ---------------------------------------------------------------- */

interface SchemaItemContext {
  commit: () => void
  field: InspectorField
  node: ElementNode
}

type FieldMapper = (context: SchemaItemContext) => SFormSchemaItem

/**
 * 标量字段统一映射到 s-form 内置 TDesign 控件（与应用其余表单同一视觉语言）：
 * - 文本 / 数值类 commit 挂 onBlur（TDesign Input 的 change 逐键触发，挂它会让撤销栈逐键爆炸；
 *   InputNumber blur 钳制发生在内部 handleBlur 调 onBlur 之前，commit 快照已含钳制结果）
 * - select / switch 是离散动作，commit 挂 onChange（useVModel 先 emit update:modelValue 再回调
 *   onChange，commit 时 node 已写回）
 */
function mapNumberField({ commit, field }: SchemaItemContext): SFormSchemaItem {
  return {
    field: field.key,
    label: field.label,
    props: {
      max: field.max,
      min: field.min,
      onBlur: commit,
      size: 'small',
      step: field.step,
      suffix: field.unit,
      theme: 'normal',
    },
    type: 'inputNumber',
  }
}

function mapStringField({ commit, field }: SchemaItemContext): SFormSchemaItem {
  return {
    field: field.key,
    label: field.label,
    props: {
      onBlur: commit,
      placeholder: field.placeholder,
      size: 'small',
    },
    type: 'input',
  }
}

function mapTextareaField({
  commit,
  field,
}: SchemaItemContext): SFormSchemaItem {
  return {
    field: field.key,
    label: field.label,
    props: {
      autosize: { maxRows: 3, minRows: 3 },
      onBlur: commit,
      placeholder: field.placeholder,
    },
    type: 'textarea',
  }
}

function mapSelectField({ commit, field }: SchemaItemContext): SFormSchemaItem {
  return {
    field: field.key,
    label: field.label,
    props: {
      onChange: commit,
      options: field.options ?? [],
      size: 'small',
    },
    type: 'select',
  }
}

function mapBooleanField({
  commit,
  field,
}: SchemaItemContext): SFormSchemaItem {
  return {
    field: field.key,
    label: field.label,
    props: { onChange: commit, size: 'small' },
    type: 'switch',
  }
}

function mapColorField({ commit, field }: SchemaItemContext): SFormSchemaItem {
  return {
    field: field.key,
    label: field.label,
    props: {
      allowNone: true,
      onCommit: commit,
    },
    type: 'colorField',
  }
}

function mapImageField({ commit, field }: SchemaItemContext): SFormSchemaItem {
  return {
    field: field.key,
    label: field.label,
    props: { onCommit: commit },
    type: 'imageField',
  }
}

/**
 * table 字段只传 node 引用：schema computed 不得读取 node.props（reactive deep
 * 依赖会让任意属性写入重建整个 schema，SForm 全量重挂导致输入焦点丢失、
 * blur commit 永不触发）；columns/rows/bindings 的响应式读取下沉到控件内部。
 */
function mapTableField({ commit, field, node }: SchemaItemContext): SFormSchemaItem {
  return {
    field: field.key,
    label: field.label,
    props: {
      node,
      onCommit: commit,
      tableMode: field.tableMode ?? 'rows',
    },
    type: 'tableField',
  }
}

const FIELD_MAPPERS: Record<InspectorField['type'], FieldMapper> = {
  boolean: mapBooleanField,
  color: mapColorField,
  image: mapImageField,
  number: mapNumberField,
  select: mapSelectField,
  string: mapStringField,
  table: mapTableField,
  textarea: mapTextareaField,
}

/** showIf 的可见性语义翻译为 s-form 的 hidden（隐藏字段不渲染，值保留） */
function applyVisibility(item: SFormSchemaItem, field: InspectorField): void {
  const showIf = field.showIf
  if (!showIf) {
    return
  }
  item.hidden = (context: { values: SFormValues }) => {
    return !showIf(context.values)
  }
}

/** 统一处理可见性联动与 label / help 插槽，映射器只负责控件 props */
function buildSchemaItem(field: InspectorField): SFormSchemaItem {
  const item = FIELD_MAPPERS[field.type]({
    commit: emitCommit,
    field,
    node: props.node,
  })
  applyVisibility(item, field)
  item.itemSlots = {
    help: makeHelpSlot(field),
    label: makeLabelSlot(field),
  }
  return item
}

const schema = computed<SFormSchema>(() => {
  return props.fields.map((field) => buildSchemaItem(field))
})

/* ---------------------------------------------------------------- */
/* label / help 插槽：11px 紧凑标签；bindable 字段附绑定入口与提示      */
/* ---------------------------------------------------------------- */

function makeLabelSlot(field: InspectorField): SFormSlotConfig['label'] {
  return () => {
    if (!field.bindable) {
      return h('span', { class: 'text-[11px]' }, field.label)
    }
    const bound = isFieldBound(field)
    return h('span', { class: 'text-[11px]' }, [
      field.label,
      h(
        'span',
        {
          class: [
            'ml-1 inline-flex h-3.5 w-3.5 cursor-pointer items-center justify-center',
            bound ? 'text-accent' : 'text-ink-dim/60 hover:text-ink',
          ],
          onClick: () => {
            openBindingPicker(field)
          },
          title: bound
            ? `已绑定：${bindingHint(field)}（点击修改）`
            : '绑定数据字段',
        },
        [h(Icon, { class: 'h-3 w-3', name: 'link' })],
      ),
    ])
  }
}

function makeHelpSlot(field: InspectorField): SFormSlotConfig['help'] {
  return () => {
    const nodes: VNodeChild[] = []
    const hint = bindingHint(field)
    if (hint) {
      nodes.push(
        h(
          'p',
          {
            class:
              'mt-0.5 truncate font-mono text-[10px] leading-4 text-accent/90',
            title: hint,
          },
          hint,
        ),
      )
    }
    if (field.help) {
      nodes.push(
        h(
          'p',
          { class: 'mt-0.5 text-[10px] leading-4 text-ink-dim/70' },
          field.help,
        ),
      )
    }
    return nodes
  }
}

/* ---------------------------------------------------------------- */
/* 数据绑定：picker 状态集中于此，写回沿用 inspector-field 的两种语义   */
/* ---------------------------------------------------------------- */

const pickerField = ref<InspectorField | null>(null)

/** 表格行绑定存在 node.bindings.rows，其余绑定以内嵌表达式写在属性里 */
function isRowsTableField(field: InspectorField): boolean {
  return field.type === 'table' && (field.tableMode ?? 'rows') === 'rows'
}

function isFieldBound(field: InspectorField): boolean {
  if (isRowsTableField(field)) {
    return Boolean(props.node.bindings?.rows)
  }
  return containsExpression(props.node.props[field.key])
}

function currentBindingPath(field: InspectorField): string {
  if (isRowsTableField(field)) {
    return props.node.bindings?.rows ?? ''
  }
  const value = props.node.props[field.key]
  if (typeof value === 'string') {
    const match = value.match(/\{\{\s*([^{}]+?)\s*\}\}/)
    if (match) {
      return match[1].split('|')[0].trim()
    }
  }
  return ''
}

/** 内容类属性（文本 / 编码内容）：绑定表达式可追加而非覆盖 */
function isContentField(field: InspectorField): boolean {
  return field.type === 'string' || field.type === 'textarea'
}

function bindingHint(field: InspectorField): string {
  if (isRowsTableField(field)) {
    const rows = props.node.bindings?.rows
    return rows ? `行数据 ← ${rows}` : ''
  }
  return isFieldBound(field) ? currentBindingPath(field) : ''
}

function openBindingPicker(field: InspectorField): void {
  pickerField.value = field
}

function closeBindingPicker(): void {
  pickerField.value = null
}

const pickerMode = computed<'collection' | 'field'>(() => {
  const field = pickerField.value
  if (field && isRowsTableField(field)) {
    return 'collection'
  }
  return 'field'
})

const pickerInitialPath = computed(() => {
  const field = pickerField.value
  return field ? currentBindingPath(field) : ''
})

const pickerTitle = computed(() => {
  const field = pickerField.value
  return field ? `绑定${field.label}` : ''
})

const pickerAppendable = computed(() => {
  const field = pickerField.value
  return field ? isContentField(field) : false
})

const pickerContent = computed(() => {
  const field = pickerField.value
  if (!field) {
    return ''
  }
  const value = props.node.props[field.key]
  return typeof value === 'string' ? value : ''
})

/** 应用绑定：结构化写 bindings.rows；内容类属性按「追加 / 替换」写表达式 */
function applyBinding(
  path: string,
  mode: 'append' | 'replace' = 'replace',
): void {
  const field = pickerField.value
  closeBindingPicker()
  if (!field) {
    return
  }
  if (isRowsTableField(field)) {
    props.node.bindings = { ...props.node.bindings, rows: path }
    emit('commit')
    return
  }
  const current = props.node.props[field.key]
  const currentText = typeof current === 'string' ? current : ''
  if (mode === 'append' && currentText) {
    props.node.props[field.key] = `${currentText}{{ ${path} }}`
  } else {
    props.node.props[field.key] = `{{ ${path} }}`
  }
  emit('commit')
}

function emitCommit(): void {
  pendingCommit = false
  emit('commit')
}
</script>

<style scoped>
/* 对齐旧版 inspector 的紧凑密度：收起表单项的默认间距 */
.inspector-form :deep(.t-form__item) {
  margin-bottom: 2px;
}

.inspector-form :deep(.t-form__label) {
  padding-top: 3px;
}
</style>
