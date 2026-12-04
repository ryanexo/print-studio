<script setup lang="ts">
import { computed, h, ref, watch } from 'vue'

import type {
  ActionProps,
  ButtonGroupClickContext,
} from '../../../components/button-group'
import type { SFormSchema, SFormValues } from '../../../components/s-form'
import type { RepeatGroup } from '../../../core/types'
import type { DialogSession } from '../../stores/types'

import { BaseDialog } from '../../../components/base-dialog'
import { ButtonGroup } from '../../../components/button-group'
import { trans } from '../../../locales/runtime'
import { useDialogSession } from '../../composables/use-dialog-session'
import { useEditorContext } from '../../context/editor-context'
import BindingPicker from '../binding/binding-picker.vue'
import DesignerForm from '../forms/designer-form.vue'
import HintText from '../ui/hint-text.vue'
import Icon from '../ui/icon.vue'

const props = defineProps<{ session?: DialogSession }>()
const ctx = useEditorContext()
const store = ctx.store()
const { cancel, confirm, dialog, isActive } = useDialogSession(
  'repeat',
  () => props.session,
)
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
  positionMode: 'fixed',
})
const meta = ref<{ elementIds: string[]; id: null | string }>({
  elementIds: [],
  id: null,
})

const DIRECTION_OPTIONS = computed(() => {
  return [
    {
      label: trans('designer.repeatDialog.verticalLayoutOption'),
      value: 'vertical',
    },
    { label: trans('designer.repeatDialog.gridLayoutOption'), value: 'grid' },
    { label: trans('designer.repeatDialog.pageLayoutOption'), value: 'page' },
  ]
})

const schema = computed<SFormSchema>(() => {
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
          setPickerOpen(true)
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
      field: 'positionMode',
      hidden: pageOnly,
      label: trans('designer.repeatDialog.positionModeLabel'),
      props: {
        options: [
          {
            label: trans('designer.repeatDialog.fixedPositionOption'),
            value: 'fixed',
          },
          {
            label: trans('designer.repeatDialog.flowPositionOption'),
            value: 'flow',
          },
        ],
      },
      type: 'select',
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
      type: 'validatedNumber',
    },
    {
      field: 'gapY',
      hidden: pageOnly,
      label: trans('designer.repeatDialog.verticalGapLabel'),
      props: {
        max: 200,
        min: 0,
        step: 0.5,
        suffix: trans('designer.repeatDialog.distanceUnit'),
        theme: 'normal',
      },
      type: 'validatedNumber',
    },
    {
      field: 'columns',
      help: trans('designer.repeatDialog.columnsHint'),
      hidden: gridOnly,
      label: trans('designer.repeatDialog.columnsLabel'),
      props: {
        integer: true,
        max: 20,
        min: 1,
        step: 1,
        suffix: trans('designer.repeatDialog.columnUnit'),
        theme: 'normal',
      },
      type: 'validatedNumber',
    },
  ]
})

const isCreating = computed(() => {
  return meta.value.id === null
})

const applyTarget = computed(() => {
  return store.repeatGroup.getApplyTarget(
    store.page.activeId,
    meta.value.elementIds,
  )
})
const dialogTitle = computed(() => {
  if (!isCreating.value) {
    return trans('designer.repeatDialog.editTitle')
  }
  return applyTarget.value.groups.length > 0
    ? trans('designer.repeatDialog.batchTitle')
    : trans('designer.repeatDialog.createTitle')
})

const editingGroup = computed<null | RepeatGroup>(() => {
  const groupId = dialog.value.groupId
  return groupId ? (store.repeatGroup.find(groupId) ?? null) : null
})

const footerActions = computed<ActionProps[]>(() => {
  return [
    {
      id: 'ungroup',
      slots: {
        icon: () => [h(Icon, { class: 'h-3.5 w-3.5', name: 'unlink' })],
      },
      text: trans('designer.repeatDialog.ungroupButton'),
      theme: 'danger',
      variant: 'outline',
      visible: !isCreating.value,
    },
    {
      id: 'cancel',
      slots: { icon: () => [h(Icon, { class: 'h-3.5 w-3.5', name: 'close' })] },
      text: trans('designer.repeatDialog.cancelButton'),
      theme: 'default',
      variant: 'outline',
    },
    {
      id: 'confirm',
      slots: { icon: () => [h(Icon, { class: 'h-3.5 w-3.5', name: 'check' })] },
      text: trans('designer.repeatDialog.confirmButton'),
      theme: 'primary',
      variant: 'base',
    },
  ]
})

/** 网格方向才出现的字段：显隐随表单值联动（隐藏字段保留值、退出校验） */
function gridOnly({ values }: { values: SFormValues }) {
  return values.direction !== 'grid'
}

function pageOnly({ values }: { values: SFormValues }) {
  return values.direction === 'page'
}

function setPickerOpen(visible: boolean): void {
  pickerOpen.value = visible
}

function onCollectionApply(path: string): void {
  values.value = { ...values.value, collection: path }
  setPickerOpen(false)
}

function save(): void {
  if (!String(values.value.collection ?? '').trim()) {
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
    positionMode:
      values.value.positionMode === 'flow'
        ? ('flow' as const)
        : ('fixed' as const),
  }
  let id = meta.value.id
  if (id) {
    ctx.commands.invoke('repeatGroup.update', id, patch)
  } else {
    const group = ctx.commands.invoke(
      'repeatGroup.applyToSelection',
      store.page.activeId,
      meta.value.elementIds,
      patch,
    ) as RepeatGroup | undefined
    if (!group) {
      return
    }
    id = group.id
  }
  store.ui.toast(
    trans('designer.repeatDialog.groupSavedMessage', { groupName: patch.name }),
    'success',
  )
  confirm({ groupId: id, operation: 'saved' })
}

function onFooterClick(context: ButtonGroupClickContext): void {
  if (!isActive.value) {
    return
  }
  if (meta.value.id && !editingGroup.value) {
    cancel()
    return
  }

  if (context.id === 'ungroup') {
    const id = meta.value.id
    if (id) {
      ctx.commands.invoke('repeatGroup.remove', id)
      store.ui.toast(trans('designer.repeatDialog.ungroupedMessage'), 'success')
      confirm({ groupId: id, operation: 'removed' })
    }
  } else if (context.id === 'cancel') {
    cancel()
  } else if (context.id === 'confirm') {
    save()
  }
}

watch(
  [() => dialog.value.name, () => dialog.value.groupId],
  ([name, groupId]) => {
    if (name !== 'repeat') {
      return
    }

    const group = editingGroup.value
    if (groupId && !group) {
      cancel()
      return
    }
    if (group) {
      values.value = {
        collection: group.collection,
        columns: group.columns,
        direction: group.direction,
        gapX: group.gapX,
        gapY: group.gapY,
        name: group.name,
        positionMode: group.positionMode ?? 'fixed',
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
        positionMode: 'fixed',
      }
      meta.value = { elementIds: [...store.selection.ids], id: null }
    } else {
      ready.value = false
      store.ui.toast(
        trans('designer.repeatDialog.selectMembersMessage'),
        'error',
      )
      cancel()
      return
    }
    ready.value = true
  },
  { immediate: true },
)
</script>

<template>
  <base-dialog
    :visible="isActive"
    :title="dialogTitle"
    :width="430"
    @close="cancel"
  >
    <template #header>
      <icon name="loop" class="h-4 w-4 text-accent" />
      <span class="ml-1 text-xs text-ink">
        {{ dialogTitle }}
      </span>
    </template>

    <!-- 表单区：s-form schema 驱动；collectionPicker 为设计器扩展控件（插件注册） -->
    <div v-if="ready" class="flex flex-col gap-2.5">
      <designer-form v-model="values" :schema="schema" />

      <hint-text
        :text="trans('designer.collectionPickerField.relativeBindingHint')"
      />
      <hint-text
        :text="
          trans('designer.repeatDialog.memberCount', {
            count: isCreating
              ? applyTarget.elementIds.length
              : meta.elementIds.length,
          })
        "
      />

      <hint-text
        v-if="isCreating && applyTarget.groups.length > 0"
        variant="danger"
      >
        {{
          trans('designer.repeatDialog.mergeHint', {
            groupNames: applyTarget.groups
              .map((group) => group.name)
              .join('、'),
          })
        }}
      </hint-text>
      <hint-text
        v-if="
          isCreating && applyTarget.elementIds.length > meta.elementIds.length
        "
      >
        {{
          trans('designer.repeatDialog.expandedHint', {
            selectedCount: meta.elementIds.length,
            count: applyTarget.elementIds.length,
          })
        }}
      </hint-text>
    </div>
    <template #footer>
      <button-group :actions="footerActions" @click="onFooterClick" />
    </template>
  </base-dialog>

  <binding-picker
    v-if="pickerOpen"
    :sources="store.dataSource.list"
    mode="collection"
    :initial-path="String(values.collection ?? '')"
    :title="trans('designer.repeatDialog.collectionPickerTitle')"
    @apply="onCollectionApply"
    @close="setPickerOpen(false)"
  />
</template>
