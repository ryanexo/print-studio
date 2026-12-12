<script setup lang="ts">
import { computed, h, ref, watch } from 'vue'

import type {
  ActionProps,
  ButtonGroupClickContext,
} from '../../../components/button-group'
import type { SFormSchema, SFormValues } from '../../../components/s-form'
import type { FollowBlock, LayoutTarget } from '../../../core/types'
import type { DialogSession } from '../../stores/types'

import { BaseDialog } from '../../../components/base-dialog'
import { ButtonGroup } from '../../../components/button-group'
import {
  getFollowBlockIssue,
  layoutTargetKey,
} from '../../../core/follow-block'
import { layerGroupKey } from '../../../core/layer-groups'
import { trans } from '../../../locales/runtime'
import { useDialogSession } from '../../composables/use-dialog-session'
import { useRestoredUiState } from '../../composables/use-restored-ui-state'
import { useEditorContext } from '../../context/editor-context'
import DesignerField from '../forms/designer-field.vue'
import DesignerForm from '../forms/designer-form.vue'
import Icon from '../ui/icon.vue'
import FollowMemberList from './follow-member-list.vue'

const props = defineProps<{ session?: DialogSession }>()
const ctx = useEditorContext()
const store = ctx.store()
const { cancel, confirm, dialog, isActive, sessionId } = useDialogSession(
  ['follow', 'follow-join'],
  () => props.session,
)
let hasCustomGap = false
const values = ref<SFormValues>({ gap: 2, name: '', target: '' })
const meta = ref({ elementIds: [] as string[], id: '', pageId: '' })
const targetPopupVisible = ref(false)
const memberSearch = ref('')
const showSelectedMembers = ref(false)
const selectedMemberIds = computed(() => new Set(meta.value.elementIds))
const members = computed(() => {
  return meta.value.id
    ? store.element.getMany(meta.value.elementIds)
    : availableMembers(meta.value.pageId)
})
const visibleMembers = computed(() => {
  if (meta.value.id) {
    return members.value
  }
  const query = memberSearch.value.trim().toLocaleLowerCase()
  return members.value.filter((member) => {
    return (
      (!showSelectedMembers.value || selectedMemberIds.value.has(member.id)) &&
      member.name.toLocaleLowerCase().includes(query)
    )
  })
})
const memberListEmptyMessage = computed(() => {
  if (!members.value.length) {
    return trans('designer.followBlock.noMembers')
  }
  return trans('designer.followBlock.noMatchingMembers')
})
const isJoining = computed(() => dialog.value.name === 'follow-join')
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
  const gapLabel = trans('designer.followBlock.gapLabel')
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
          return {
            'data-select-option': '',
            label: entry.label,
            value: layoutTargetKey(entry.target),
          }
        }),
        popupVisible: targetPopupVisible.value,
      },
      type: 'select',
    },
    {
      field: 'gap',
      label: gapLabel,
      props: {
        allowEmpty: true,
        ariaLabel: gapLabel,
        placeholder: '',
        step: 0.5,
        suffix: 'mm',
        theme: 'normal',
      },
      type: 'validatedNumber',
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

/** 切换草稿成员；仅随成员数量更新未手动填写的默认间距。 */
function toggleMember(id: string): void {
  const ids = selectedMemberIds.value.has(id)
    ? meta.value.elementIds.filter((memberId) => memberId !== id)
    : [...meta.value.elementIds, id]
  meta.value.elementIds = ids
  if (!hasCustomGap) {
    values.value = { ...values.value, gap: getDefaultGap(ids.length) }
  }
}

function getDefaultGap(memberCount: number): number | undefined {
  return memberCount > 1 ? undefined : 2
}

function updateFormValues(next: SFormValues): void {
  if (next.gap !== values.value.gap) {
    hasCustomGap = true
  }
  values.value = next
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
    store.selection.setTargets([layerGroupKey('followBlock', block.id)])
    confirm({ groupId: block.id, operation: 'saved' })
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
  if (!isActive.value) {
    return
  }
  if (
    event.id === 'cancel' ||
    (meta.value.id && !store.followBlock.find(meta.value.id))
  ) {
    cancel()
    return
  }
  if (event.id === 'remove') {
    const id = sessionId.value
    const groupId = meta.value.id
    await ctx.commands.execute('data.removeFollow', groupId)
    store.ui.dialogs.confirm(id, { groupId, operation: 'removed' })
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
  const id = meta.value.id
  if (id) {
    const saved = ctx.commands.invoke('followBlock.update', id, {
      ...patch,
      gap: patch.gap ?? store.followBlock.find(id)?.gap ?? 0,
    })
    if (saved) {
      confirm({ groupId: id, operation: 'saved' })
    }
    return
  }

  const group = ctx.commands.invoke(
    'followBlock.create',
    meta.value.pageId,
    meta.value.elementIds,
    patch.target,
    patch.gap,
    patch.name,
  ) as FollowBlock | undefined
  if (group) {
    store.selection.setTargets([layerGroupKey('followBlock', group.id)])
    confirm({ groupId: group.id, operation: 'saved' })
  }
}

useRestoredUiState('values', (restored) => {
  if (restored && isActive.value) {
    updateFormValues({ ...values.value, ...restored })
  }
})
useRestoredUiState('select', (field) => {
  targetPopupVisible.value =
    isActive.value && !isJoining.value && field === 'target'
})

watch(
  [() => dialog.value.name, () => dialog.value.groupId],
  () => {
    if (dialog.value.name !== 'follow' && !isJoining.value) {
      return
    }
    hasCustomGap = false
    memberSearch.value = ''
    showSelectedMembers.value = false
    const { groupId } = dialog.value
    const block = store.followBlock.find(groupId ?? '')
    if (groupId && !block) {
      cancel()
      return
    }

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
      gap: block?.gap ?? getDefaultGap(meta.value.elementIds.length),
      name: block?.name ?? trans('designer.followBlock.defaultName'),
      target: block ? layoutTargetKey(block.target) : '',
    }
    if (isJoining.value) {
      values.value = { group: getPreferredJoinBlockId() }
    }
  },
  { immediate: true },
)
</script>

<template>
  <base-dialog
    :key="store.ui.restoreRevision"
    :visible="isActive"
    :title="title"
    :width="460"
    :body-padding="false"
    @close="cancel"
  >
    <div class="min-h-0 space-y-3 overflow-y-auto px-4 py-3">
      <designer-field
        v-if="!isJoining"
        :stacked="!meta.id"
        :label="trans('designer.followBlock.membersLabel')"
      >
        <div class="min-w-0 space-y-2">
          <t-input
            v-if="!meta.id"
            v-model="memberSearch"
            clearable
            :aria-label="trans('designer.followBlock.memberSearchPlaceholder')"
            :placeholder="trans('designer.followBlock.memberSearchPlaceholder')"
          />
          <div
            v-if="!meta.id"
            class="flex flex-wrap items-center justify-between gap-x-2 text-xs leading-5 text-ink-dim"
          >
            <span role="status">
              {{
                trans('designer.followBlock.selectedMembersCount', {
                  count: selectedMemberIds.size,
                })
              }}
            </span>
            <t-checkbox v-model="showSelectedMembers">
              {{ trans('designer.followBlock.showSelectedMembers') }}
            </t-checkbox>
          </div>
          <follow-member-list
            :class="{ 'h-36': !meta.id }"
            :members="visibleMembers"
            :empty-message="memberListEmptyMessage"
          >
            <template v-if="!meta.id" #default="{ member }">
              <label
                class="flex min-w-0 cursor-pointer items-center gap-2 px-2 py-1 hover:bg-panel-2"
              >
                <input
                  type="checkbox"
                  class="size-3.5 shrink-0 accent-accent"
                  :checked="selectedMemberIds.has(member.id)"
                  @change="toggleMember(member.id)"
                />
                <span class="truncate" :title="member.name">
                  {{ member.name }}
                </span>
              </label>
            </template>
          </follow-member-list>
        </div>
      </designer-field>
      <designer-form
        :model-value="values"
        :schema="schema"
        @update:model-value="updateFormValues"
      />
    </div>
    <template #footer>
      <button-group :actions="footerActions" @click="onFooterClick" />
    </template>
  </base-dialog>
</template>
