<template>
  <teleport to="body">
    <div
      v-if="store.activeDialog.name === 'repeat'"
      class="fixed inset-0 z-[1050] flex items-center justify-center bg-black/60"
      @pointerdown.self="store.closeDialog()"
    >
      <div
        class="w-[430px] rounded-[3px] border border-edge bg-panel shadow-2xl"
      >
        <div class="flex h-10 items-center border-b border-edge px-3">
          <icon name="loop" class="h-4 w-4 text-accent" />
          <span class="ml-1 text-[12px] text-ink">
            {{ isCreating ? '组合为循环区块' : '循环区块设置' }}
          </span>
          <div class="flex-1"></div>
          <button class="text-ink-dim hover:text-ink" @click="close">
            <icon name="close" class="h-4 w-4" />
          </button>
        </div>

        <!-- 表单区：s-form schema 驱动；collectionPicker 为设计器扩展控件（插件注册） -->
        <div v-if="ready" class="flex flex-col gap-2.5 px-4 py-3">
          <s-form v-model="values" :schema="schema" :form-props="formProps" />

          <p class="text-[10px] text-ink-dim">
            成员元素：{{ meta.elementIds.length }} 个
          </p>

          <p
            v-if="conflictGroup"
            class="rounded-sm bg-danger/10 px-2 py-1.5 text-[10px] leading-4 text-danger"
          >
            选中的元素已属于区块「{{
              conflictGroup.name
            }}」，需先解除原区块才能重新组合
          </p>

          <div
            class="flex items-center justify-between border-t border-edge pt-3"
          >
            <button-group :actions="ungroupActions" @click="onUngroupClick" />
            <button-group :actions="footerActions" @click="onFooterClick" />
          </div>
        </div>
      </div>
    </div>
  </teleport>

  <binding-picker
    v-if="pickerOpen"
    :sources="store.document.dataSources ?? []"
    mode="collection"
    :initial-path="String(values.collection ?? '')"
    title="选择循环集合（数组字段）"
    @apply="onCollectionApply"
    @close="pickerOpen = false"
  />
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import type {
  ActionProps,
  ButtonGroupClickContext,
} from '@/components/button-group'
import type { SFormSchema, SFormValues } from '@/components/s-form'
import type { RepeatGroup } from '@/core/types'

import { ButtonGroup } from '@/components/button-group'
import { SForm } from '@/components/s-form'
import { useEditorStore } from '@/designer/stores/editor-store'

import Icon from '../../ui/icon.vue'
import BindingPicker from '../binding/binding-picker.vue'

const store = useEditorStore()
const pickerOpen = ref(false)
const ready = ref(false)

/**
 * 表单值只承载 s-form 字段；区块身份（id / elementIds）不属于表单编辑面，
 * 独立保存在 meta 中供保存 / 解除动作使用。
 */
const values = ref<SFormValues>({
  collection: '',
  columns: 2,
  direction: 'vertical',
  gapX: 2,
  gapY: 2,
  name: '',
})
const meta = ref<{ elementIds: string[]; id: null | string }>({
  elementIds: [],
  id: null,
})

const formProps = {
  colon: false,
  labelAlign: 'right' as const,
  labelWidth: 76,
  requiredMark: false,
  showErrorMessage: false,
}

const DIRECTION_OPTIONS = [
  { label: '纵向堆叠（明细区块）', value: 'vertical' },
  { label: '网格平铺（标签）', value: 'grid' },
]

/** 网格方向才出现的字段：显隐随表单值联动（隐藏字段保留值、退出校验） */
const gridOnly = ({ values }: { values: SFormValues }) =>
  values.direction !== 'grid'

const schema: SFormSchema = [
  { field: 'name', label: '名称', type: 'input' },
  {
    field: 'collection',
    label: '绑定数组',
    props: { onOpen: () => (pickerOpen.value = true) },
    type: 'collectionPicker',
  },
  {
    field: 'direction',
    label: '排布方向',
    props: { options: DIRECTION_OPTIONS },
    type: 'select',
  },
  {
    field: 'gapY',
    label: '垂直间距',
    props: { max: 200, min: 0, step: 0.5, suffix: 'mm', theme: 'normal' },
    type: 'inputNumber',
  },
  {
    field: 'columns',
    hidden: gridOnly,
    label: '列数',
    props: {
      max: 20,
      min: 1,
      step: 1,
      suffix: '列',
      theme: 'normal',
      tips: '超出页宽自动收敛',
    },
    type: 'inputNumber',
  },
  {
    field: 'gapX',
    hidden: gridOnly,
    label: '列间距',
    props: { max: 200, min: 0, step: 0.5, suffix: 'mm', theme: 'normal' },
    type: 'inputNumber',
  },
]

const isCreating = computed(() => meta.value.id === null)

/** 创建模式下，选中元素已属于其他区块时的防重复提示 */
const conflictGroup = computed<null | RepeatGroup>(() => {
  if (!isCreating.value) {
    return null
  }
  return (
    meta.value.elementIds
      .map((id) => store.findGroupByElementId(id))
      .find((group) => group != null) ?? null
  )
})

const editingGroup = computed<null | RepeatGroup>(() => {
  const groupId = store.activeDialog.groupId
  return groupId ? (store.getGroupById(groupId) ?? null) : null
})

watch(
  () => store.activeDialog.name,
  (name) => {
    if (name !== 'repeat') {
      return
    }
    const group = editingGroup.value
    if (group) {
      values.value = {
        collection: group.collection,
        columns: group.columns,
        direction: group.direction,
        gapX: group.gapX,
        gapY: group.gapY,
        name: group.name,
      }
      meta.value = { elementIds: [...group.elementIds], id: group.id }
    } else if (store.selectionIds.length > 0 && store.activePage) {
      values.value = {
        collection: '',
        columns: 2,
        direction: 'vertical',
        gapX: 2,
        gapY: 2,
        name: `循环区块 ${(store.document.repeatGroups?.length ?? 0) + 1}`,
      }
      meta.value = { elementIds: [...store.selectionIds], id: null }
    } else {
      ready.value = false
      store.toast('请先选中要组合的元素', 'error')
      store.closeDialog()
      return
    }
    ready.value = true
  },
  { immediate: true },
)

function onCollectionApply(path: string): void {
  values.value = { ...values.value, collection: path }
  pickerOpen.value = false
}

function onUngroupClick(context: ButtonGroupClickContext): void {
  if (context.id !== 'ungroup') {
    return
  }
  const id = meta.value.id
  if (id) {
    store.removeRepeatGroup(id)
    store.toast('区块已解除（元素保留）', 'success')
  }
  store.closeDialog()
}

function save(): void {
  if (!values.value.collection) {
    store.toast('请先绑定数组字段', 'error')
    return
  }
  const patch = {
    collection: String(values.value.collection ?? '').trim(),
    columns: Math.max(1, Math.trunc(Number(values.value.columns) || 1)),
    direction: values.value.direction as RepeatGroup['direction'],
    gapX: Math.max(0, Number(values.value.gapX) || 0),
    gapY: Math.max(0, Number(values.value.gapY) || 0),
    name: String(values.value.name ?? '').trim() || '循环区块',
  }
  const id = meta.value.id
  if (id) {
    store.updateRepeatGroup(id, patch)
  } else {
    const group = store.createRepeatGroup(
      store.activePageId,
      meta.value.elementIds,
    )
    if (!group) {
      return
    }
    store.updateRepeatGroup(group.id, patch)
  }
  store.toast(`循环区块「${patch.name}」已保存`, 'success')
  store.closeDialog()
}

const ungroupActions = computed<ActionProps[]>(() => [
  {
    id: 'ungroup',
    text: '解除区块',
    theme: 'danger',
    variant: 'outline',
    visible: !isCreating.value,
  },
])

const footerActions = computed<ActionProps[]>(() => [
  { id: 'cancel', text: '取消', theme: 'default', variant: 'outline' },
  { id: 'confirm', text: '确定', theme: 'primary', variant: 'base' },
])

function onFooterClick(context: ButtonGroupClickContext): void {
  if (context.id === 'cancel') {
    store.closeDialog()
  } else if (context.id === 'confirm') {
    save()
  }
}

function close(): void {
  store.closeDialog()
}
</script>
