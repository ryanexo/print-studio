<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import type { DataSource, DataSourceField } from '@/core/types'

import Icon from '../../ui/icon.vue'
import FieldTree from './field-tree.vue'

const props = defineProps<{
  /** 追加模式：提供「追加 / 替换」两个动作（内容类属性绑定用）；缺省仅替换 */
  appendable?: boolean
  /** 被绑定属性的现有内容（追加模式下的确认提示用） */
  currentContent?: string
  initialPath?: string
  /** field：选择标量字段；collection：仅可选数组字段（表格行 / 循环区块集合） */
  mode?: 'collection' | 'field'
  /** 相对模式：以该数组路径的元素字段为树根，输出相对路径（表格列绑定用） */
  relativeTo?: string
  sources: DataSource[]
  title?: string
}>()

const emit = defineEmits<{
  apply: [path: string, mode?: 'append' | 'replace']
  close: []
}>()

const activeSource = ref<DataSource | null>(null)
const selectedPath = ref('')
const expression = ref('')
/** 点击了不可选字段时的提示（如集合模式下点了标量） */
const rejectedHint = ref('')
/** 替换有内容时的二次确认状态 */
const confirmingReplace = ref(false)

/** 现有内容是否有实际值（非空白） */
const hasContent = computed(function () {
  return Boolean(props.currentContent && props.currentContent.trim().length > 0)
})

/** 确认条里展示的现有内容（过长截断） */
const currentContentDisplay = computed(function () {
  const value = props.currentContent ?? ''
  return value.length > 60 ? `${value.slice(0, 60)}…` : value
})

watch(expression, function () {
  // 表达式变化（重新选择字段 / 手动编辑）时撤销待确认状态
  confirmingReplace.value = false
})

/** schema 树中是否含有数组字段（任意层级） */
function containsArray(fields: DataSourceField[]): boolean {
  return fields.some(function (field) {
    return field.type === 'array' || containsArray(field.children ?? [])
  })
}

watch(
  function () {
    return props.sources
  },
  function (sources) {
    if (sources.length === 0) {
      activeSource.value = null
      return
    }
    if (!sources.includes(activeSource.value as DataSource)) {
      // 集合模式优先落在含数组字段的数据源，避免打开即"全场不可点"
      const preferred =
        props.mode === 'collection'
          ? sources.find(function (source) {
              return containsArray(source.schema)
            })
          : undefined
      activeSource.value = preferred ?? sources[0]
    }
  },
  { immediate: true },
)

watch(
  function () {
    return props.initialPath
  },
  function (path) {
    expression.value = path ?? ''
    selectedPath.value = ''
  },
  { immediate: true },
)

/** 相对模式：定位 relativeTo 指向的数组字段，取其元素字段作为树根 */
const relativeFields = computed<DataSourceField[] | null>(function () {
  if (!props.relativeTo) {
    return null
  }
  for (const source of props.sources) {
    const field = findFieldByPath(source.schema, props.relativeTo)
    if (field?.type === 'array' && field.children?.length) {
      return field.children
    }
  }
  return []
})

const treeFields = computed<DataSourceField[]>(function () {
  if (relativeFields.value) {
    return relativeFields.value
  }
  return activeSource.value?.schema ?? []
})

/** 树根前缀 = 数据源键（相对模式下根为循环元素字段，无前缀） */
const treePrefix = computed(function () {
  return relativeFields.value ? '' : (activeSource.value?.key ?? '')
})

/** schema 根部仅一个数组字段 → 该数组即数据源本身（路径 = 数据源键，字段名不参与路径） */
const isTransparentRoot = computed(function () {
  if (relativeFields.value) {
    return false
  }
  const schema = activeSource.value?.schema ?? []
  return schema.length === 1 && schema[0].type === 'array'
})

const treeHint = computed(function () {
  if (props.sources.length === 0) {
    return '暂无数据源'
  }
  if (relativeFields.value !== null && relativeFields.value.length === 0) {
    return `「${props.relativeTo}」未声明元素字段，请在数据源管理中补充 schema`
  }
  if (props.mode === 'collection') {
    return '展开树找到「数组」字段并点击选择'
  }
  return '展开树并点击要绑定的字段'
})

const modeHint = computed(function () {
  if (props.mode === 'collection') {
    return '此选择器只接受数组字段，用作行数据 / 循环集合。'
  }
  if (props.relativeTo) {
    return '输出相对路径，在循环上下文（表格行 / 循环区块）内逐行取值。'
  }
  if (props.appendable) {
    return '点击字段生成表达式后选择写入方式：「追加」拼到现有内容末尾，「替换」覆盖现有内容（需确认）。'
  }
  return '点击字段自动生成表达式；数组内字段将生成 items[0].name 形式的绝对引用。'
})

/** 字段树点击统一裁决：可选则生成表达式（集合模式点中数组直接应用），不可选给出原因 */
function onSelect(path: string, field: DataSourceField): void {
  rejectedHint.value = ''
  if (props.mode === 'collection') {
    if (field.type === 'array') {
      selectedPath.value = path
      expression.value = path
      emit('apply', path, 'replace')
      return
    }
    rejectedHint.value = `「${field.label || field.name}」不是数组字段——循环集合只能绑定「数组」，请点击带「数组」徽标的字段，或切换数据源`
    return
  }
  if (field.type === 'object' || field.type === 'array') {
    rejectedHint.value = `「${field.label || field.name}」是${field.type === 'array' ? '数组' : '对象'}——请展开后选择其下的具体字段（文本 / 数值 / 布尔 / 日期）`
    return
  }
  selectedPath.value = path
  expression.value = path
}

/** 追加 / 替换统一入口：替换有内容时先进入二次确认，不直接写入 */
function submit(mode: 'append' | 'replace'): void {
  const value = expression.value.trim()
  if (!value) {
    rejectedHint.value = '请先在上方选择字段或手动输入绑定表达式'
    return
  }
  if (mode === 'replace' && hasContent.value) {
    confirmingReplace.value = true
    return
  }
  emit('apply', value, mode)
}

/** 确认条中的「确认替换」 */
function confirmReplace(): void {
  const value = expression.value.trim()
  confirmingReplace.value = false
  if (!value) {
    return
  }
  emit('apply', value, 'replace')
}

function findFieldByPath(
  fields: DataSourceField[],
  path: string,
): DataSourceField | undefined {
  const segments = path.split('.')
  let current = fields
  let found: DataSourceField | undefined
  for (const segment of segments) {
    found = current.find(function (field) {
      return field.name === segment
    })
    if (!found) {
      return undefined
    }
    current = found.children ?? []
  }
  return found
}
</script>

<template>
  <teleport to="body">
    <div
      class="fixed inset-0 z-[1060] flex items-center justify-center bg-black/50"
      @pointerdown.self="emit('close')"
    >
      <div
        class="flex h-[520px] w-[720px] flex-col overflow-hidden rounded-[3px] border border-edge bg-panel shadow-2xl"
      >
        <div
          class="flex h-10 shrink-0 items-center gap-2 border-b border-edge px-3"
        >
          <icon name="link" class="h-4 w-4 text-accent" />
          <span class="text-[12px] text-ink">{{ title ?? '数据绑定' }}</span>
          <div class="flex-1"></div>
          <button class="text-ink-dim hover:text-ink" @click="emit('close')">
            <icon name="close" class="h-4 w-4" />
          </button>
        </div>

        <div class="flex min-h-0 flex-1">
          <!-- 第一层：选择数据源 -->
          <div
            class="flex w-[190px] shrink-0 flex-col border-r border-edge bg-panel-2"
          >
            <div
              class="px-3 pb-1 pt-2 text-[10px] uppercase tracking-wide text-ink-dim"
            >
              1 · 数据源
            </div>
            <div class="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
              <button
                v-for="source in sources"
                :key="source.key"
                type="button"
                class="mb-1 flex w-full items-center gap-1.5 rounded-sm px-2 py-1.5 text-left text-[11px]"
                :class="
                  activeSource?.key === source.key
                    ? 'bg-accent/15 text-accent'
                    : 'text-ink hover:bg-panel-3'
                "
                @click="activeSource = source"
              >
                <icon name="database" class="h-3.5 w-3.5 shrink-0" />
                <span class="min-w-0 flex-1">
                  <span class="block truncate">{{ source.label }}</span>
                  <span class="block truncate text-[10px] text-ink-dim/70">
                    {{ source.key }}
                  </span>
                </span>
              </button>
              <p
                v-if="sources.length === 0"
                class="px-2 py-3 text-[11px] leading-5 text-ink-dim"
              >
                暂无数据源。请先通过菜单「数据 → 数据源管理…」创建。
              </p>
            </div>
          </div>

          <!-- 第二层：展开字段树 -->
          <div class="flex min-w-0 flex-1 flex-col">
            <div
              class="flex items-center gap-2 px-3 pb-1 pt-2 text-[10px] uppercase tracking-wide text-ink-dim"
            >
              <span>
                2 ·
                {{
                  relativeTo
                    ? `「${relativeTo}」元素字段（相对路径）`
                    : '选择字段'
                }}
              </span>
            </div>
            <div class="min-h-0 flex-1 overflow-y-auto px-3 pb-2">
              <field-tree
                v-if="treeFields.length > 0"
                :fields="treeFields"
                :path-prefix="treePrefix"
                :array-indexing="!relativeTo"
                :transparent-root-array="isTransparentRoot"
                :selected="selectedPath"
                @select="onSelect"
              />
              <p v-else class="py-3 text-[11px] leading-5 text-ink-dim">
                {{ treeHint }}
              </p>
            </div>

            <!-- 第三层：表达式预览 + 手动输入 -->
            <div class="shrink-0 border-t border-edge px-3 py-2">
              <div
                class="mb-1 flex items-center gap-2 text-[10px] text-ink-dim"
              >
                <span>
                  3 · 绑定表达式（可手动输入，支持格式化 number:2 / currency:¥ /
                  date:yyyy-MM-dd）
                </span>
              </div>
              <div class="flex items-center gap-2">
                <input
                  v-model="expression"
                  type="text"
                  class="min-w-0 flex-1 rounded-sm border border-edge bg-panel-3 px-2 py-1 font-mono text-[11px] text-ink outline-none focus:border-accent"
                  placeholder="如 data.orderNo 或 {{ data.amount | currency:¥:2 }} 中的路径"
                  spellcheck="false"
                />
                <template v-if="appendable">
                  <button
                    type="button"
                    class="picker-btn"
                    title="保留现有内容，把表达式追加到末尾"
                    @click="submit('append')"
                  >
                    <icon
                      name="plus"
                      class="mr-1 inline-block h-3 w-3 align-[-1px]"
                    />
                    追加
                  </button>
                  <button
                    type="button"
                    class="picker-btn picker-btn-primary"
                    title="用表达式覆盖现有内容"
                    @click="submit('replace')"
                  >
                    <icon
                      name="swap"
                      class="mr-1 inline-block h-3 w-3 align-[-1px]"
                    />
                    替换
                  </button>
                </template>
                <button
                  v-else
                  type="button"
                  class="picker-btn picker-btn-primary"
                  @click="submit('replace')"
                >
                  应用
                </button>
              </div>
              <p
                v-if="rejectedHint"
                class="mt-1 text-[10px] leading-4 text-danger"
              >
                {{ rejectedHint }}
              </p>
              <!-- 替换二次确认：现有内容将被覆盖，须用户确认后才写入 -->
              <div
                v-if="confirmingReplace"
                class="mt-1 flex items-center gap-2 rounded-sm border border-danger/40 bg-danger/10 px-2 py-1"
              >
                <icon name="swap" class="h-3.5 w-3.5 shrink-0 text-danger" />
                <span class="min-w-0 flex-1 truncate text-[11px] text-ink">
                  替换将覆盖现有内容：
                  <span class="font-mono text-danger" :title="currentContent">
                    {{ currentContentDisplay }}
                  </span>
                </span>
                <button
                  type="button"
                  class="picker-btn picker-btn-danger"
                  @click="confirmReplace"
                >
                  确认替换
                </button>
                <button
                  type="button"
                  class="picker-btn"
                  @click="confirmingReplace = false"
                >
                  取消
                </button>
              </div>
              <p class="mt-1 text-[10px] leading-4 text-ink-dim/70">
                {{ modeHint }}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  </teleport>
</template>

<style scoped>
.picker-btn {
  border-radius: 4px;
  border: 1px solid var(--color-edge);
  background: var(--color-panel-3);
  padding: 4px 14px;
  font-size: 12px;
  color: var(--color-ink);
  white-space: nowrap;
}

.picker-btn:hover {
  border-color: var(--color-accent);
}

.picker-btn-primary {
  background: var(--color-accent);
  border-color: var(--color-accent);
  color: #fff;
}

.picker-btn-danger {
  background: var(--color-danger);
  border-color: var(--color-danger);
  color: #fff;
}
</style>
