<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import type {
  ActionProps,
  ButtonGroupClickContext,
} from '@/components/button-group'
import type { SFormSchema, SFormValues } from '@/components/s-form'
import type { RepeatGroup } from '@/core/types'

import { BaseDialog } from '@/components/base-dialog'
import { ButtonGroup } from '@/components/button-group'
import { SForm } from '@/components/s-form'
import { useEditorContext } from '@/designer/context/editor-context'
import { trans } from '@/locales/runtime'

import Icon from '../../ui/icon.vue'
import BindingPicker from '../binding/binding-picker.vue'

const store = useEditorContext().store()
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

const DIRECTION_OPTIONS = computed(function () {
  return [
    {
      label: trans('designer.repeatDialog.verticalLayoutOption'),
      value: 'vertical',
    },
    { label: trans('designer.repeatDialog.gridLayoutOption'), value: 'grid' },
  ]
})

/** 网格方向才出现的字段：显隐随表单值联动（隐藏字段保留值、退出校验） */
function gridOnly({ values }: { values: SFormValues }) {
  return values.direction !== 'grid'
}

const schema = computed<SFormSchema>(function () {
  return [
    {
      field: 'name',
      label: trans('designer.repeatDialog.nameLabel'),
      type: 'input',
    },
    {
      field: 'collection',
      label: trans('designer.repeatDialog.collectionLabel'),
      props: {
        onOpen: function () {
          return (pickerOpen.value = true)
        },
      },
      type: 'collectionPicker',
    },
    {
      field: 'direction',
      label: trans('designer.repeatDialog.layoutLabel'),
      props: { options: DIRECTION_OPTIONS.value },
      type: 'select',
    },
    {
      field: 'gapY',
      label: trans('designer.repeatDialog.verticalGapLabel'),
      props: {
        max: 200,
        min: 0,
        step: 0.5,
        suffix: trans('designer.repeatDialog.distanceUnit'),
        theme: 'normal',
      },
      type: 'inputNumber',
    },
    {
      field: 'columns',
      hidden: gridOnly,
      label: trans('designer.repeatDialog.columnsLabel'),
      props: {
        max: 20,
        min: 1,
        step: 1,
        suffix: trans('designer.repeatDialog.columnUnit'),
        theme: 'normal',
        tips: trans('designer.repeatDialog.columnsHint'),
      },
      type: 'inputNumber',
    },
    {
      field: 'gapX',
      hidden: gridOnly,
      label: trans('designer.repeatDialog.columnGapLabel'),
      props: {
        max: 200,
        min: 0,
        step: 0.5,
        suffix: trans('designer.repeatDialog.distanceUnit'),
        theme: 'normal',
      },
      type: 'inputNumber',
    },
  ]
})

const isCreating = computed(function () {
  return meta.value.id === null
})

/** 创建模式下，选中元素已属于其他区块时的防重复提示 */
const conflictGroup = computed<null | RepeatGroup>(function () {
  if (!isCreating.value) {
    return null
  }
  return store.repeatGroup.getByElements(meta.value.elementIds)[0] ?? null
})

const editingGroup = computed<null | RepeatGroup>(function () {
  const groupId = store.ui.activeDialog.groupId
  return groupId ? (store.repeatGroup.find(groupId) ?? null) : null
})

watch(
  function () {
    return store.ui.activeDialog.name
  },
  function (name) {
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
    } else if (store.selection.ids.length > 0 && store.page.active) {
      values.value = {
        collection: '',
        columns: 2,
        direction: 'vertical',
        gapX: 2,
        gapY: 2,
        name: trans('designer.repeatDialog.numberedGroupName', {
          groupNumber: store.repeatGroup.list.length + 1,
        }),
      }
      meta.value = { elementIds: [...store.selection.ids], id: null }
    } else {
      ready.value = false
      store.ui.toast(
        trans('designer.repeatDialog.selectMembersMessage'),
        'error',
      )
      store.ui.closeDialog()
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
    store.repeatGroup.remove(id)
    store.ui.toast(trans('designer.repeatDialog.ungroupedMessage'), 'success')
  }
  store.ui.closeDialog()
}

function save(): void {
  if (!values.value.collection) {
    store.ui.toast(
      trans('designer.repeatDialog.collectionRequiredMessage'),
      'error',
    )
    return
  }
  const patch = {
    collection: String(values.value.collection ?? '').trim(),
    columns: Math.max(1, Math.trunc(Number(values.value.columns) || 1)),
    direction: values.value.direction as RepeatGroup['direction'],
    gapX: Math.max(0, Number(values.value.gapX) || 0),
    gapY: Math.max(0, Number(values.value.gapY) || 0),
    name:
      String(values.value.name ?? '').trim() ||
      trans('designer.repeatDialog.defaultGroupName'),
  }
  const id = meta.value.id
  if (id) {
    store.repeatGroup.update(id, patch)
  } else {
    const group = store.repeatGroup.create(
      store.page.activeId,
      meta.value.elementIds,
    )
    if (!group) {
      return
    }
    store.repeatGroup.update(group.id, patch)
  }
  store.ui.toast(
    trans('designer.repeatDialog.groupSavedMessage', { groupName: patch.name }),
    'success',
  )
  store.ui.closeDialog()
}

const ungroupActions = computed<ActionProps[]>(function () {
  return [
    {
      id: 'ungroup',
      text: trans('designer.repeatDialog.ungroupButton'),
      theme: 'danger',
      variant: 'outline',
      visible: !isCreating.value,
    },
  ]
})

const footerActions = computed<ActionProps[]>(function () {
  return [
    {
      id: 'cancel',
      text: trans('designer.repeatDialog.cancelButton'),
      theme: 'default',
      variant: 'outline',
    },
    {
      id: 'confirm',
      text: trans('designer.repeatDialog.confirmButton'),
      theme: 'primary',
      variant: 'base',
    },
  ]
})

function onFooterClick(context: ButtonGroupClickContext): void {
  if (context.id === 'cancel') {
    store.ui.closeDialog()
  } else if (context.id === 'confirm') {
    save()
  }
}

function close(): void {
  store.ui.closeDialog()
}
</script>

<template>
  <base-dialog
    :visible="store.ui.activeDialog.name === 'repeat'"
    :title="
      isCreating
        ? trans('designer.repeatDialog.createTitle')
        : trans('designer.repeatDialog.editTitle')
    "
    :width="430"
    @close="close"
  >
    <template #header>
      <icon name="loop" class="h-4 w-4 text-accent" />
      <span class="ml-1 text-[12px] text-ink">
        {{
          isCreating
            ? trans('designer.repeatDialog.createTitle')
            : trans('designer.repeatDialog.editTitle')
        }}
      </span>
    </template>

    <!-- 表单区：s-form schema 驱动；collectionPicker 为设计器扩展控件（插件注册） -->
    <div v-if="ready" class="flex flex-col gap-2.5">
      <s-form v-model="values" :schema="schema" :form-props="formProps" />

      <p class="text-[10px] text-ink-dim">
        {{
          trans('designer.repeatDialog.memberCount', {
            count: meta.elementIds.length,
          })
        }}
      </p>

      <p
        v-if="conflictGroup"
        class="rounded-sm bg-danger/10 px-2 py-1.5 text-[10px] leading-4 text-danger"
      >
        {{
          trans('designer.repeatDialog.conflictHint', {
            groupName: conflictGroup?.name ?? '',
          })
        }}
      </p>
    </div>
    <template #footer>
      <div class="flex w-full items-center justify-between gap-2">
        <button-group :actions="ungroupActions" @click="onUngroupClick" />
        <button-group :actions="footerActions" @click="onFooterClick" />
      </div>
    </template>
  </base-dialog>

  <binding-picker
    v-if="pickerOpen"
    :sources="store.dataSource.list"
    mode="collection"
    :initial-path="String(values.collection ?? '')"
    :title="trans('designer.repeatDialog.collectionPickerTitle')"
    @apply="onCollectionApply"
    @close="pickerOpen = false"
  />
</template>
