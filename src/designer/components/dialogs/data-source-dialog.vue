<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import type { DataSource } from '@/core/types'

import { inferSchemaFromValue, isValidSourceKey } from '@/core/data-source'
import { useEditorContext } from '@/designer/context/editor-context'

import Icon from '../../ui/icon.vue'
import SchemaTreeEditor from '../binding/schema-tree-editor.vue'

const store = useEditorContext().store()

const sources = computed<DataSource[]>(function () {
  return store.dataSource.list
})
const editingKey = ref<null | string>(null)
const draft = ref<DataSource | null>(null)
const sampleJson = ref('')
const sampleError = ref('')
const schemaDirty = ref(false)

const keyError = computed(function () {
  const key = draft.value?.key?.trim() ?? ''
  if (!key) {
    return '键名不能为空'
  }
  if (!isValidSourceKey(key)) {
    return '键名只能包含字母、数字、下划线，且以字母开头'
  }
  const conflict = key !== editingKey.value && store.dataSource.has(key)
  if (conflict) {
    return `键名「${key}」已存在`
  }
  return ''
})

watch(
  function () {
    return store.ui.activeDialog.name
  },
  function (name) {
    if (name !== 'datasource') {
      return
    }
    editingKey.value = null
    draft.value = null
    sampleJson.value = ''
    sampleError.value = ''
    if (sources.value.length > 0) {
      selectSource(sources.value[0].key)
    }
  },
  { immediate: true },
)

function selectSource(key: string): void {
  const source = store.dataSource.get(key)
  if (!source) {
    return
  }
  editingKey.value = key
  draft.value = JSON.parse(JSON.stringify(source)) as DataSource
  sampleJson.value =
    source.sampleData === undefined
      ? ''
      : JSON.stringify(source.sampleData, null, 2)
  sampleError.value = ''
  schemaDirty.value = false
}

function createSource(): void {
  editingKey.value = null
  draft.value = {
    description: '',
    key: '',
    label: '',
    schema: [{ name: 'field1', type: 'string' }],
  }
  sampleJson.value = ''
  sampleError.value = ''
}

/** 示例 JSON → 推断 schema（数组 / 对象 / 标量均可） */
function inferFromSample(): void {
  if (!draft.value) {
    return
  }
  sampleError.value = ''
  const text = sampleJson.value.trim()
  if (!text) {
    sampleError.value = '示例数据为空'
    return
  }
  try {
    const parsed = JSON.parse(text) as unknown
    draft.value.schema = inferSchemaFromValue(parsed)
    schemaDirty.value = true
    store.ui.toast('已按示例数据生成结构', 'success')
  } catch (error) {
    sampleError.value = `JSON 解析失败：${error instanceof Error ? error.message : '格式不正确'}`
  }
}

function save(): void {
  if (!draft.value) {
    return
  }
  if (keyError.value) {
    return
  }
  let sampleData: unknown
  const text = sampleJson.value.trim()
  if (text) {
    try {
      sampleData = JSON.parse(text) as unknown
      sampleError.value = ''
    } catch {
      sampleError.value = '示例数据不是合法 JSON，无法保存'
      return
    }
  }
  const source: DataSource = {
    description: draft.value.description?.trim() || undefined,
    key: draft.value.key.trim(),
    label: draft.value.label.trim() || draft.value.key.trim(),
    sampleData,
    schema: JSON.parse(
      JSON.stringify(draft.value.schema),
    ) as DataSource['schema'],
  }
  store.dataSource.upsert(source)
  editingKey.value = source.key
  store.ui.toast(`数据源「${source.label}」已保存`, 'success')
}

function removeSource(): void {
  if (!draft.value || editingKey.value === null) {
    return
  }
  store.dataSource.remove(editingKey.value)
  editingKey.value = null
  draft.value = null
  sampleJson.value = ''
  store.ui.toast('数据源已删除')
}
</script>

<template>
  <teleport to="body">
    <div
      v-if="store.ui.activeDialog.name === 'datasource'"
      class="fixed inset-0 z-[1050] flex items-center justify-center bg-black/60"
      @pointerdown.self="store.ui.closeDialog()"
    >
      <div
        class="flex h-[600px] w-[760px] flex-col overflow-hidden rounded-[3px] border border-edge bg-panel shadow-2xl"
      >
        <div
          class="flex h-10 shrink-0 items-center gap-2 border-b border-edge px-3"
        >
          <icon name="database" class="h-4 w-4 text-accent" />
          <span class="text-[12px] text-ink">数据源管理</span>
          <span class="text-[10px] text-ink-dim">
            模板级 · 定义数据结构与示例数据
          </span>
          <div class="flex-1"></div>
          <button
            class="text-ink-dim hover:text-ink"
            @click="store.ui.closeDialog()"
          >
            <icon name="close" class="h-4 w-4" />
          </button>
        </div>

        <div class="flex min-h-0 flex-1">
          <!-- 左：数据源列表 -->
          <div
            class="flex w-[200px] shrink-0 flex-col border-r border-edge bg-panel-2"
          >
            <div class="min-h-0 flex-1 overflow-y-auto p-2">
              <button
                v-for="source in sources"
                :key="source.key"
                type="button"
                class="mb-1 flex w-full flex-col items-start rounded-sm px-2 py-1.5 text-left"
                :class="
                  editingKey === source.key
                    ? 'bg-accent/15 text-accent'
                    : 'text-ink hover:bg-panel-3'
                "
                @click="selectSource(source.key)"
              >
                <span class="text-[11px]">
                  {{ source.label || source.key }}
                </span>
                <span class="text-[10px] text-ink-dim/70">
                  {{ source.key }}
                  <span
                    v-if="source.schema.some((field) => field.type === 'array')"
                    class="text-accent/80"
                  >
                    · 含数组
                  </span>
                </span>
              </button>
              <p
                v-if="sources.length === 0"
                class="px-2 py-3 text-[11px] leading-5 text-ink-dim"
              >
                还没有数据源，点击下方按钮创建。
              </p>
            </div>
            <div class="border-t border-edge p-2">
              <button
                type="button"
                class="dialog-btn w-full"
                @click="createSource"
              >
                + 新建数据源
              </button>
            </div>
          </div>

          <!-- 右：编辑表单 -->
          <div
            v-if="draft"
            class="flex min-w-0 flex-1 flex-col overflow-y-auto px-4 py-3"
          >
            <div class="mb-3 flex items-center gap-3">
              <label class="flex items-center gap-1 text-[11px]">
                <span class="w-[52px] text-right text-ink-dim">键名</span>
                <input
                  v-model="draft.key"
                  type="text"
                  class="w-[130px] rounded-sm border border-edge bg-panel-3 px-1.5 py-1 font-mono text-[11px] text-ink outline-none focus:border-accent"
                  placeholder="如 data / items"
                  spellcheck="false"
                />
              </label>
              <label class="flex items-center gap-1 text-[11px]">
                <span class="w-[52px] text-right text-ink-dim">名称</span>
                <input
                  v-model="draft.label"
                  type="text"
                  class="min-w-0 w-[150px] rounded-sm border border-edge bg-panel-3 px-1.5 py-1 text-[11px] text-ink outline-none focus:border-accent"
                  placeholder="显示名称"
                />
              </label>
            </div>
            <p v-if="keyError" class="mb-2 text-[11px] text-danger">
              {{ keyError }}
            </p>

            <label class="mb-3 flex items-start gap-1 text-[11px]">
              <span class="w-[52px] shrink-0 pt-1 text-right text-ink-dim">
                说明
              </span>
              <input
                v-model="draft.description"
                type="text"
                class="min-w-0 flex-1 rounded-sm border border-edge bg-panel-3 px-1.5 py-1 text-[11px] text-ink outline-none focus:border-accent"
                placeholder="数据用途说明（可选）"
              />
            </label>

            <div class="mb-1 text-[11px] font-medium text-ink">
              数据结构（Schema）
            </div>
            <p class="mb-2 text-[10px] leading-4 text-ink-dim/70">
              手工维护字段树，或粘贴示例 JSON
              后点「按示例生成结构」。绑定选择器读取此结构，即使没有真实数据也能选字段。
            </p>
            <schema-tree-editor
              v-model:fields="draft.schema"
              @change="schemaDirty = true"
            />

            <div class="mb-1 mt-4 flex items-center gap-2">
              <span class="text-[11px] font-medium text-ink">
                示例数据（JSON）
              </span>
              <button type="button" class="dialog-btn" @click="inferFromSample">
                按示例生成结构
              </button>
              <div class="flex-1"></div>
            </div>
            <textarea
              v-model="sampleJson"
              class="h-[150px] w-full resize-y rounded-sm border border-edge bg-panel-3 p-2 font-mono text-[11px] leading-5 text-ink outline-none focus:border-accent"
              placeholder='粘贴示例 JSON，如 {"orderNo": "SO2026...", "amount": 1280.5}'
              spellcheck="false"
            ></textarea>
            <p v-if="sampleError" class="mt-1 text-[11px] text-danger">
              {{ sampleError }}
            </p>

            <div class="mt-4 flex items-center justify-end gap-2 pb-1">
              <button
                type="button"
                class="dialog-btn dialog-btn-danger"
                :disabled="editingKey === null"
                @click="removeSource"
              >
                删除
              </button>
              <button
                type="button"
                class="dialog-btn dialog-btn-primary"
                @click="save"
              >
                保存
              </button>
            </div>
          </div>
          <div
            v-else
            class="flex min-w-0 flex-1 items-center justify-center text-[12px] text-ink-dim"
          >
            选择或新建一个数据源开始编辑
          </div>
        </div>
      </div>
    </div>
  </teleport>
</template>

<style scoped>
.dialog-btn {
  border-radius: 4px;
  border: 1px solid var(--color-edge);
  background: var(--color-panel-3);
  padding: 4px 14px;
  font-size: 12px;
  color: var(--color-ink);
  white-space: nowrap;
}

.dialog-btn:hover:not(:disabled) {
  border-color: var(--color-accent);
}

.dialog-btn:disabled {
  opacity: 0.4;
}

.dialog-btn-primary {
  background: var(--color-accent);
  border-color: var(--color-accent);
  color: #fff;
}

.dialog-btn-danger:hover:not(:disabled) {
  border-color: var(--color-danger, #e5484d);
  color: var(--color-danger, #e5484d);
}
</style>
