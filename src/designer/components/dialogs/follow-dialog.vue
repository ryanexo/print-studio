<script setup lang="ts">
import { computed, h, ref, watch } from 'vue'

import type {
  ActionProps,
  ButtonGroupClickContext,
} from '@/components/button-group'
import type { SFormSchema, SFormValues } from '@/components/s-form'
import type { FollowBlock, LayoutTarget } from '@/core/types'

import { BaseDialog } from '@/components/base-dialog'
import { ButtonGroup } from '@/components/button-group'
import { getFollowBlockIssue, layoutTargetKey } from '@/core/follow-block'
import { useRestoredUiState } from '@/designer/composables/use-restored-ui-state'
import { useEditorContext } from '@/designer/context/editor-context'
import { trans } from '@/locales/runtime'

import DesignerField from '../forms/designer-field.vue'
import DesignerForm from '../forms/designer-form.vue'
import Icon from '../ui/icon.vue'

const ctx = useEditorContext()
const store = ctx.store()
const values = ref<SFormValues>({ gap: 2, name: '', target: '' })
const meta = ref({ elementIds: [] as string[], id: '', pageId: '' })
const targetPopupVisible = ref(false)
const memberOptions = computed(() => {
  return availableMembers(meta.value.pageId).map((node) => {
    return { label: node.name, value: node.id }
  })
})
const isJoining = computed(() => store.ui.activeDialog.name === 'follow-join')
const joinableBlocks = computed(() =>
  store.followBlock.getJoinable(meta.value.elementIds),
)
const title = computed(() => {
  if (isJoining.value) {
    return trans('designer.followBlock.joinTitle')
  }
  return trans(
    meta.value.id
      ? 'designer.followBlock.settingsTitle'
      : 'designer.followBlock.createTitle',
  )
})
const targets = computed(() => {
  const document = store.document.data
  const page = store.page.get(meta.value.pageId)
  const members = new Set([
    ...(document.repeatGroups ?? []).flatMap((group) => group.elementIds),
    ...(document.followBlocks ?? []).flatMap((block) => block.elementIds),
    ...meta.value.elementIds,
  ])
  const candidates: { label: string; target: LayoutTarget }[] = [
    ...(page?.elements ?? [])
      .filter((node) => !members.has(node.id))
      .map((node) => {
        return {
          label: node.name,
          target: { id: node.id, kind: 'element' as const },
        }
      }),
    ...store.repeatGroup.getByPage(meta.value.pageId).map((group) => {
      return {
        label: `${trans('designer.followBlock.repeatTarget')} · ${group.name}`,
        target: { id: group.id, kind: 'repeatGroup' as const },
      }
    }),
    ...store.followBlock.getByPage(meta.value.pageId).map((block) => {
      return {
        label: `${trans('designer.followBlock.defaultName')} · ${block.name}`,
        target: { id: block.id, kind: 'followBlock' as const },
      }
    }),
  ]
  return candidates.filter((candidate) => {
    const block: FollowBlock = {
      ...meta.value,
      gap: 2,
      id: meta.value.id || '__candidate__',
      name: '',
      target: candidate.target,
    }
    return !getFollowBlockIssue(document, block)
  })
})
const schema = computed<SFormSchema>(() => {
  if (isJoining.value) {
    return [
      {
        field: 'group',
        label: trans('designer.followBlock.joinGroupLabel'),
        props: {
          options: joinableBlocks.value.map((block) => {
            return { label: block.name, value: block.id }
          }),
        },
        type: 'select',
      },
    ]
  }
  return [
    {
      field: 'name',
      label: trans('designer.followBlock.nameLabel'),
      type: 'input',
    },
    {
      field: 'target',
      label: trans('designer.followBlock.targetLabel'),
      props: {
        onPopupVisibleChange: (visible: boolean) => {
          targetPopupVisible.value = visible
        },
        options: targets.value.map((entry) => {
          return { label: entry.label, value: layoutTargetKey(entry.target) }
        }),
        popupVisible: targetPopupVisible.value,
      },
      type: 'select',
    },
    {
      field: 'gap',
      label: trans('designer.followBlock.gapLabel'),
      props: { placeholder: '', step: 0.5, suffix: 'mm', theme: 'normal' },
      type: 'inputNumber',
    },
  ]
})
const footerActions = computed<ActionProps[]>(() => {
  return [
    {
      id: 'remove',
      slots: { icon: () => [h(Icon, { name: 'unlink' })] },
      text: trans('designer.followBlock.removeGroupTitle'),
      theme: 'danger',
      variant: 'outline',
      visible: Boolean(meta.value.id),
    },
    {
      id: 'cancel',
      slots: { icon: () => [h(Icon, { name: 'close' })] },
      text: trans('designer.repeatDialog.cancelButton'),
      theme: 'default',
      variant: 'outline',
    },
    {
      id: 'confirm',
      slots: { icon: () => [h(Icon, { name: 'check' })] },
      text: trans('designer.repeatDialog.confirmButton'),
      theme: 'primary',
    },
  ]
})

function availableMembers(pageId: string) {
  const unavailable = new Set([
    ...store.repeatGroup.list.flatMap((group) => group.elementIds),
    ...store.followBlock.list.flatMap((block) => block.elementIds),
  ])
  return (store.page.get(pageId)?.elements ?? []).filter(
    (node) => !unavailable.has(node.id) && !node.locked,
  )
}

function close(): void {
  if (store.ui.activeDialog.returnDialog === 'follow-manager') {
    store.ui.openDialog('follow-manager')
    return
  }
  store.ui.closeDialog()
}

function joinSelectedElements(): void {
  const block = joinableBlocks.value.find(
    (entry) => entry.id === values.value.group,
  )
  if (!block) {
    store.ui.toast(trans('designer.followBlock.joinGroupRequired'), 'error')
    return
  }

  const saved = ctx.commands.invoke(
    'followBlock.addMembers',
    block.id,
    meta.value.elementIds,
  )
  if (saved) {
    close()
  }
}

function getPreferredJoinBlockId(): string {
  const candidates = joinableBlocks.value
  const selectedBlocks = store.followBlock.getByElements(meta.value.elementIds)
  const preferred = candidates.find((entry) =>
    selectedBlocks.some((selected) => selected.id === entry.id),
  )
  if (preferred) {
    return preferred.id
  }
  if (candidates.length === 1) {
    return candidates[0]?.id ?? ''
  }
  return ''
}

async function onFooterClick(event: ButtonGroupClickContext): Promise<void> {
  if (event.id === 'cancel') {
    close()
    return
  }
  if (event.id === 'remove') {
    await ctx.commands.execute('data.removeFollow', meta.value.id)
    close()
    return
  }
  if (isJoining.value) {
    joinSelectedElements()
    return
  }
  if (!meta.value.elementIds.length) {
    store.ui.toast(trans('designer.followBlock.membersRequired'), 'error')
    return
  }
  const candidate = targets.value.find(
    (entry) => layoutTargetKey(entry.target) === values.value.target,
  )
  if (!candidate) {
    store.ui.toast(trans('designer.followBlock.targetRequired'), 'error')
    return
  }
  const patch = {
    gap:
      values.value.gap === '' || values.value.gap == null
        ? null
        : Number(values.value.gap),
    name:
      String(values.value.name ?? '').trim() ||
      trans('designer.followBlock.defaultName'),
    target: candidate.target,
  }
  const saved = meta.value.id
    ? ctx.commands.invoke('followBlock.update', meta.value.id, {
        ...patch,
        gap: patch.gap ?? store.followBlock.find(meta.value.id)?.gap ?? 0,
      })
    : ctx.commands.invoke(
        'followBlock.create',
        meta.value.pageId,
        meta.value.elementIds,
        patch.target,
        patch.gap,
        patch.name,
      )
  if (saved) {
    close()
  }
}

useRestoredUiState('values', (restored) => {
  if (
    restored &&
    (store.ui.activeDialog.name === 'follow' || isJoining.value)
  ) {
    values.value = { ...values.value, ...restored }
  }
})
useRestoredUiState('select', (field) => {
  targetPopupVisible.value =
    store.ui.activeDialog.name === 'follow' && field === 'target'
})

watch(
  () => [store.ui.activeDialog.name, store.ui.activeDialog.groupId],
  () => {
    if (store.ui.activeDialog.name !== 'follow' && !isJoining.value) {
      return
    }
    const block = store.followBlock.find(store.ui.activeDialog.groupId ?? '')
    const availableIds = new Set(
      availableMembers(store.scope.active.id).map((node) => node.id),
    )
    meta.value = block
      ? {
          elementIds: [...block.elementIds],
          id: block.id,
          pageId: block.pageId,
        }
      : {
          elementIds: isJoining.value
            ? [...store.selection.ids]
            : store.selection.ids.filter((id) => availableIds.has(id)),
          id: '',
          pageId: store.scope.active.id,
        }
    values.value = {
      gap: block?.gap ?? (meta.value.elementIds.length > 1 ? undefined : 2),
      name: block?.name ?? trans('designer.followBlock.defaultName'),
      target: block ? layoutTargetKey(block.target) : '',
    }
    if (isJoining.value) {
      values.value = { group: getPreferredJoinBlockId() }
    }
  },
  { immediate: true },
)

watch(
  () => meta.value.elementIds.length,
  (count) => {
    if (!meta.value.id && count > 1 && values.value.gap !== undefined) {
      values.value = { ...values.value, gap: undefined }
    }
  },
)
</script>

<template>
  <base-dialog
    :key="store.ui.restoreRevision"
    :visible="store.ui.activeDialog.name === 'follow' || isJoining"
    :title="title"
    :width="430"
    @close="close"
  >
    <designer-field
      v-if="!isJoining"
      :label="trans('designer.followBlock.membersLabel')"
    >
      <t-select
        v-if="!meta.id"
        v-model="meta.elementIds"
        multiple
        :options="memberOptions"
        :aria-label="trans('designer.followBlock.membersLabel')"
      />
      <div v-else class="break-words text-[12px] leading-[18px]">
        {{
          store.element
            .getMany(meta.elementIds)
            .map((node) => node.name)
            .join('、')
        }}
      </div>
    </designer-field>
    <designer-form v-model="values" :schema="schema" />
    <template #footer>
      <button-group :actions="footerActions" @click="onFooterClick" />
    </template>
  </base-dialog>
</template>
