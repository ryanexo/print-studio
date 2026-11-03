<template>
  <teleport to="body">
    <div
      v-if="store.activeDialog.name === 'repeat'"
      class="fixed inset-0 z-[1050] flex items-center justify-center bg-black/60"
      @pointerdown.self="store.closeDialog()"
    >
      <div class="w-[430px] rounded-lg border border-edge bg-panel shadow-2xl">
        <div class="flex h-10 items-center border-b border-edge px-3">
          <icon name="loop" class="h-4 w-4 text-accent" />
          <span class="ml-1 text-[12px] text-ink">{{ isCreating ? '组合为循环区块' : '循环区块设置' }}</span>
          <div class="flex-1"></div>
          <button class="text-ink-dim hover:text-ink" @click="close">
            <icon name="close" class="h-4 w-4" />
          </button>
        </div>

        <div v-if="form" class="flex flex-col gap-2.5 px-4 py-3 text-[11px]">
          <label class="flex items-center gap-2">
            <span class="w-[76px] text-right text-ink-dim">名称</span>
            <input v-model="form.name" type="text" class="field-input" />
          </label>

          <div class="flex items-center gap-2">
            <span class="w-[76px] shrink-0 text-right text-ink-dim">绑定数组</span>
            <button type="button" class="field-input !w-auto min-w-0 flex-1 truncate text-left" @click="pickerOpen = true">
              <template v-if="form.collection">
                <icon name="link" class="mr-1 inline h-3 w-3 text-accent" />{{ form.collection }}
              </template>
              <template v-else>
                <span class="text-danger">未绑定 —— 点击选择数组字段</span>
              </template>
            </button>
          </div>
          <p class="pl-[88px] text-[10px] leading-4 text-ink-dim/70">
            区块成员按数组逐项生成副本；成员内的绑定可用相对路径（如 name）逐项取值
          </p>

          <label class="flex items-center gap-2">
            <span class="w-[76px] text-right text-ink-dim">排布方向</span>
            <select v-model="form.direction" class="field-input">
              <option value="vertical">纵向堆叠（明细区块）</option>
              <option value="grid">网格平铺（标签）</option>
            </select>
          </label>

          <label class="flex items-center gap-2">
            <span class="w-[76px] text-right text-ink-dim">垂直间距</span>
            <input v-model.number="form.gapY" type="number" :min="0" :max="200" step="0.5" class="field-input" />
            <span class="text-ink-dim">mm</span>
          </label>

          <template v-if="form.direction === 'grid'">
            <label class="flex items-center gap-2">
              <span class="w-[76px] text-right text-ink-dim">列数</span>
              <input v-model.number="form.columns" type="number" :min="1" :max="20" step="1" class="field-input" />
              <span class="text-ink-dim">列（超出页宽自动收敛）</span>
            </label>
            <label class="flex items-center gap-2">
              <span class="w-[76px] text-right text-ink-dim">列间距</span>
              <input v-model.number="form.gapX" type="number" :min="0" :max="200" step="0.5" class="field-input" />
              <span class="text-ink-dim">mm</span>
            </label>
          </template>

          <p class="text-[10px] text-ink-dim">成员元素：{{ form.elementIds.length }} 个</p>

          <p
            v-if="conflictGroup"
            class="rounded-sm bg-danger/10 px-2 py-1.5 text-[10px] leading-4 text-danger"
          >
            选中的元素已属于区块「{{ conflictGroup.name }}」，需先解除原区块才能重新组合
          </p>

          <div class="flex items-center justify-between border-t border-edge pt-3">
            <button v-if="!isCreating" type="button" class="dialog-btn dialog-btn-danger" @click="ungroup">
              解除区块
            </button>
            <div class="flex-1"></div>
            <button type="button" class="dialog-btn" @click="close">取消</button>
            <button type="button" class="dialog-btn dialog-btn-primary" @click="save">确定</button>
          </div>
        </div>
      </div>
    </div>
  </teleport>

  <binding-picker
    v-if="pickerOpen"
    :sources="store.document.dataSources ?? []"
    mode="collection"
    :initial-path="form?.collection ?? ''"
    title="选择循环集合（数组字段）"
    @apply="onCollectionApply"
    @close="pickerOpen = false"
  />
</template>

<script setup lang="ts">
import type { RepeatGroup } from '@/core/types'
import { useEditorStore } from '@/designer/stores/editor-store'
import { computed, reactive, ref, watch } from 'vue'
import Icon from '../../ui/icon.vue'
import BindingPicker from '../binding/binding-picker.vue'

const store = useEditorStore()
const pickerOpen = ref(false)
const form = ref<ReactiveGroup | null>(null)

interface ReactiveGroup extends Pick<RepeatGroup, 'name' | 'collection' | 'direction' | 'gapY' | 'gapX' | 'columns' | 'elementIds'> {
  id: string | null
}

const isCreating = computed(() => form.value?.id === null)

/** 创建模式下，选中元素已属于其他区块时的防重复提示 */
const conflictGroup = computed<RepeatGroup | null>(() => {
  if (!isCreating.value || !form.value) {
    return null
  }
  return form.value.elementIds
    .map(id => store.findGroupByElementId(id))
    .find(group => group != null) ?? null
})

const editingGroup = computed<RepeatGroup | null>(() => {
  const groupId = store.activeDialog.groupId
  return groupId ? store.getGroupById(groupId) ?? null : null
})

watch(
  () => store.activeDialog.name,
  (name) => {
    if (name !== 'repeat') {
      return
    }
    const group = editingGroup.value
    if (group) {
      form.value = reactive({ ...group, id: group.id })
    }
    else if (store.selectionIds.length > 0 && store.activePage) {
      form.value = reactive({
        id: null,
        name: `循环区块 ${(store.document.repeatGroups?.length ?? 0) + 1}`,
        collection: '',
        direction: 'vertical' as const,
        gapY: 2,
        gapX: 2,
        columns: 2,
        elementIds: [...store.selectionIds],
      })
    }
    else {
      form.value = null
      store.toast('请先选中要组合的元素', 'error')
      store.closeDialog()
    }
  },
  { immediate: true },
)

function onCollectionApply(path: string): void {
  if (form.value) {
    form.value.collection = path
  }
  pickerOpen.value = false
}

function save(): void {
  if (!form.value) {
    return
  }
  if (!form.value.collection) {
    store.toast('请先绑定数组字段', 'error')
    return
  }
  const patch = {
    name: form.value.name.trim() || '循环区块',
    collection: form.value.collection.trim(),
    direction: form.value.direction,
    gapY: Math.max(0, Number(form.value.gapY) || 0),
    gapX: Math.max(0, Number(form.value.gapX) || 0),
    columns: Math.max(1, Math.trunc(Number(form.value.columns) || 1)),
  }
  if (form.value.id) {
    store.updateRepeatGroup(form.value.id, patch)
  }
  else {
    const group = store.createRepeatGroup(store.activePageId, form.value.elementIds)
    if (!group) {
      return
    }
    store.updateRepeatGroup(group.id, patch)
  }
  store.toast(`循环区块「${patch.name}」已保存`, 'success')
  store.closeDialog()
}

function ungroup(): void {
  const id = form.value?.id
  if (id) {
    store.removeRepeatGroup(id)
    store.toast('区块已解除（元素保留）', 'success')
  }
  store.closeDialog()
}

function close(): void {
  store.closeDialog()
}
</script>

<style scoped>
.field-input {
  width: 100%;
  border-radius: 3px;
  border: 1px solid var(--color-edge);
  background: var(--color-panel-3);
  padding: 4px 8px;
  color: var(--color-ink);
  outline: none;
  font-size: 11px;
}

.field-input:focus {
  border-color: var(--color-accent);
}

.dialog-btn {
  border-radius: 4px;
  border: 1px solid var(--color-edge);
  background: var(--color-panel-3);
  padding: 4px 14px;
  font-size: 12px;
  color: var(--color-ink);
}

.dialog-btn:hover {
  border-color: var(--color-accent);
}

.dialog-btn-primary {
  background: var(--color-accent);
  border-color: var(--color-accent);
  color: #fff;
}

.dialog-btn-danger:hover {
  border-color: var(--color-danger);
  color: var(--color-danger);
}
</style>
