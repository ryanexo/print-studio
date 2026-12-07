<script setup lang="ts">
import { computed, ref } from 'vue'

import type { DialogSession } from '../../stores/types'

import { BaseDialog } from '../../../components/base-dialog'
import { PopupLayerSelect } from '../../../components/popup-layer/popup-layer-select'
import { useClassPrefix } from '../../../composables/use-class-prefix'
import { trans } from '../../../locales/runtime'
import { useDialogSession } from '../../composables/use-dialog-session'
import { useEditorContext } from '../../context/editor-context'
import EmptyState from '../ui/empty-state.vue'
import Icon from '../ui/icon.vue'

const bem = useClassPrefix()
const props = defineProps<{ session?: DialogSession }>()
const ctx = useEditorContext()
const store = ctx.store()
const { cancel, isActive, sessionId } = useDialogSession(
  'repeat-manager',
  () => props.session,
)
const search = ref('')
const pageId = ref('')
const pendingRemovalId = ref<null | string>(null)
const removingPage = ref(false)
const pageOptions = computed(() => {
  return [
    { label: trans('designer.repeatManager.allPagesLabel'), value: '' },
    ...store.page.list.map((page) => {
      return { label: page.name, value: page.id }
    }),
  ]
})
const groups = computed(() => {
  const query = search.value.trim().toLocaleLowerCase()
  return store.repeatGroup.list.filter((group) => {
    return (
      (!pageId.value || group.pageId === pageId.value) &&
      (!query ||
        `${group.name} ${group.collection}`.toLocaleLowerCase().includes(query))
    )
  })
})
const pendingRemoval = computed(() => {
  return store.repeatGroup.find(pendingRemovalId.value ?? '')
})

function execute(id: string, ...args: unknown[]): void {
  void ctx.commands.dispatch(id, ...args)
}

async function removeGroup(): Promise<void> {
  if (pendingRemoval.value) {
    await ctx.commands.execute(
      'data.removeRepeatGroup',
      pendingRemoval.value.id,
    )
  }
  pendingRemovalId.value = null
}

async function removePageGroups(): Promise<void> {
  await ctx.commands.execute('data.removePageGroups')
  removingPage.value = false
}
</script>

<template>
  <base-dialog
    :visible="isActive"
    :title="trans('designer.repeatManager.dialogTitle')"
    :width="760"
    :height="540"
    :body-padding="false"
    @close="cancel()"
  >
    <div class="flex min-h-0 flex-1 flex-col">
      <div class="flex gap-2 border-b border-edge p-3">
        <div class="min-w-0 flex-1">
          <t-input
            v-model="search"
            clearable
            :aria-label="trans('designer.repeatManager.searchPlaceholder')"
            :placeholder="trans('designer.repeatManager.searchPlaceholder')"
          />
        </div>
        <div class="w-45 shrink-0">
          <popup-layer-select
            v-model="pageId"
            :aria-label="trans('designer.repeatManager.pageLabel')"
            :options="pageOptions"
          />
        </div>
      </div>
      <div class="min-h-0 flex-1 overflow-auto">
        <table
          data-component="block-manager"
          class="w-full table-fixed text-left text-xs"
          :class="bem('block-manager')"
        >
          <thead class="sticky top-0 z-10 bg-panel-2 text-ink-dim">
            <tr>
              <th class="px-3 py-2 font-normal">
                {{ trans('designer.repeatManager.nameLabel') }}
              </th>
              <th class="w-35 px-3 py-2 font-normal">
                {{ trans('designer.repeatManager.pageLabel') }}
              </th>
              <th class="w-18 px-3 py-2 font-normal">
                {{ trans('designer.repeatManager.membersLabel') }}
              </th>
              <th class="w-32 px-3 py-2 font-normal">
                {{ trans('designer.repeatManager.actionsLabel') }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="group in groups"
              :key="group.id"
              class="border-b border-edge hover:bg-panel-2"
            >
              <td class="px-3 py-2">
                <div class="truncate text-ink" :title="group.name">
                  {{ group.name }}
                </div>
                <div class="truncate text-ink-dim" :title="group.collection">
                  {{
                    group.collection ||
                    trans('designer.repeatManager.unboundLabel')
                  }}
                </div>
              </td>
              <td
                class="truncate px-3 py-2"
                :title="store.page.get(group.pageId)?.name"
              >
                {{ store.page.get(group.pageId)?.name }}
              </td>
              <td class="px-3 py-2">{{ group.elementIds.length }}</td>
              <td class="px-3 py-2">
                <div class="flex gap-1">
                  <t-button
                    shape="square"
                    variant="text"
                    :title="trans('designer.repeatManager.locateLabel')"
                    :aria-label="trans('designer.repeatManager.locateLabel')"
                    @click="execute('data.locateRepeatGroup', group.id)"
                  >
                    <template #icon>
                      <icon name="locate" class="h-4 w-4" />
                    </template>
                  </t-button>
                  <t-button
                    shape="square"
                    variant="text"
                    :title="trans('designer.repeatManager.editLabel')"
                    :aria-label="trans('designer.repeatManager.editLabel')"
                    @click="
                      execute('data.editRepeatGroup', group.id, sessionId)
                    "
                  >
                    <template #icon>
                      <icon name="sliders" class="h-4 w-4" />
                    </template>
                  </t-button>
                  <t-button
                    shape="square"
                    theme="danger"
                    variant="text"
                    :title="trans('designer.repeatManager.ungroupLabel')"
                    :aria-label="trans('designer.repeatManager.ungroupLabel')"
                    @click="pendingRemovalId = group.id"
                  >
                    <template #icon>
                      <icon name="close" class="h-4 w-4" />
                    </template>
                  </t-button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
        <empty-state
          v-if="groups.length === 0"
          icon="loop"
          :message="
            trans(
              store.repeatGroup.list.length
                ? 'designer.repeatManager.noResultsMessage'
                : 'designer.repeatManager.emptyMessage',
            )
          "
        />
      </div>
    </div>
    <template #footer>
      <span class="mr-auto text-xs text-ink-dim">
        {{
          trans('designer.repeatManager.countLabel', { count: groups.length })
        }}
      </span>
      <t-button
        theme="danger"
        variant="outline"
        :disabled="store.repeatGroup.activePageGroups.length === 0"
        @click="removingPage = true"
      >
        {{ trans('designer.builtins.deletePageRepeatGroupsTitle') }}
      </t-button>
      <t-button variant="outline" @click="cancel()">
        <template #icon><icon name="close" class="h-3.5 w-3.5" /></template>
        {{ trans('designer.repeatManager.closeButton') }}
      </t-button>
    </template>
  </base-dialog>
  <base-dialog
    v-if="pendingRemoval"
    :visible="true"
    :title="trans('designer.repeatManager.ungroupTitle')"
    :width="380"
    :confirm-btn="{
      content: trans('designer.repeatManager.ungroupLabel'),
      theme: 'danger',
    }"
    @confirm="removeGroup"
    @cancel="pendingRemovalId = null"
    @close="pendingRemovalId = null"
  >
    {{
      trans('designer.repeatManager.ungroupMessage', {
        groupName: pendingRemoval.name,
      })
    }}
  </base-dialog>
  <base-dialog
    :visible="removingPage"
    :title="trans('designer.builtins.deletePageRepeatGroupsTitle')"
    :width="420"
    :confirm-btn="{
      content: trans('designer.builtins.deletePageRepeatGroupsTitle'),
      theme: 'danger',
    }"
    @confirm="removePageGroups"
    @cancel="removingPage = false"
    @close="removingPage = false"
  >
    {{
      trans('designer.repeatManager.removePageMessage', {
        pageName: store.page.get(store.page.activeId)?.name,
        count: store.repeatGroup.activePageGroups.length,
      })
    }}
  </base-dialog>
</template>

<style scoped src="./block-manager.css"></style>
