<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import { BaseDialog } from '@/components/base-dialog'
import { useEditorContext } from '@/designer/context/editor-context'
import { trans } from '@/locales/runtime'

import Icon from '../ui/icon.vue'

const ctx = useEditorContext()
const store = ctx.store()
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

watch(
  () => store.ui.activeDialog.name,
  (name, previousName) => {
    pendingRemovalId.value = null
    removingPage.value = false
    if (name === 'repeat-manager' && previousName !== 'repeat') {
      search.value = ''
      pageId.value = ''
    }
  },
)
</script>

<template>
  <base-dialog
    :visible="store.ui.activeDialog.name === 'repeat-manager'"
    :title="trans('designer.repeatManager.dialogTitle')"
    :width="760"
    :height="540"
    :body-padding="false"
    @close="store.ui.closeDialog()"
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
        <div class="w-[180px] shrink-0">
          <t-select
            v-model="pageId"
            :aria-label="trans('designer.repeatManager.pageLabel')"
            :options="pageOptions"
          />
        </div>
      </div>
      <div class="min-h-0 flex-1 overflow-auto">
        <table class="block-manager w-full table-fixed text-left text-[12px]">
          <thead class="sticky top-0 z-10 bg-panel-2 text-ink-dim">
            <tr>
              <th class="px-3 py-2 font-normal">
                {{ trans('designer.repeatManager.nameLabel') }}
              </th>
              <th class="w-[140px] px-3 py-2 font-normal">
                {{ trans('designer.repeatManager.pageLabel') }}
              </th>
              <th class="w-[70px] px-3 py-2 font-normal">
                {{ trans('designer.repeatManager.membersLabel') }}
              </th>
              <th class="w-[130px] px-3 py-2 font-normal">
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
                      execute(
                        'data.editRepeatGroup',
                        group.id,
                        'repeat-manager',
                      )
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
        <div
          v-if="groups.length === 0"
          class="p-8 text-center text-[12px] text-ink-dim"
          role="status"
        >
          {{
            trans(
              store.repeatGroup.list.length
                ? 'designer.repeatManager.noResultsMessage'
                : 'designer.repeatManager.emptyMessage',
            )
          }}
        </div>
      </div>
    </div>
    <template #footer>
      <span class="mr-auto text-[12px] text-ink-dim">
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
      <t-button variant="outline" @click="store.ui.closeDialog()">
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
