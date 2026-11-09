<script setup lang="ts">
import { onScopeDispose, ref, watch } from 'vue'

import type {
  TemplateLibraryCatalog,
  TemplateLibraryEntry,
} from '@/designer/template-library/types'

import { BaseDialog } from '@/components/base-dialog'
import { useEditorContext } from '@/designer/context/editor-context'
import { i18n, trans } from '@/locales/runtime'

const ctx = useEditorContext()
const store = ctx.store()

const catalog = ref<TemplateLibraryCatalog>({ failures: [], sections: [] })
const loading = ref(false)
let loadGeneration = 0

async function loadCatalog(): Promise<void> {
  loadGeneration += 1
  const generation = loadGeneration
  loading.value = true

  try {
    const result = await ctx.templateLibrary.collect()
    if (generation !== loadGeneration) {
      return
    }

    catalog.value = result
    for (const failure of result.failures) {
      void ctx.errors.capture(failure.error, { source: 'templateLibrary' })
    }
  } catch (error) {
    void ctx.errors.capture(error, { source: 'templateLibrary' })
  } finally {
    if (generation === loadGeneration) {
      loading.value = false
    }
  }
}

function selectEntry(entry: TemplateLibraryEntry): void {
  void ctx.commands.dispatch('templateLibrary.apply', entry)
}

function invalidateCatalogLoad(): void {
  loadGeneration += 1
}

watch(
  [() => store.ui.activeDialog.name, i18n.global.locale],
  ([name], _previous, onCleanup) => {
    onCleanup(invalidateCatalogLoad)
    if (name === 'template-library') {
      void loadCatalog()
    }
  },
  { immediate: true },
)

onScopeDispose(invalidateCatalogLoad)
</script>

<template>
  <base-dialog
    :visible="store.ui.activeDialog.name === 'template-library'"
    :title="trans('designer.templateLibrary.dialogTitle')"
    :width="420"
    :footer="false"
    @close="store.ui.closeDialog()"
  >
    <div class="max-h-[60vh] overflow-auto px-3 py-2 text-[12px]">
      <p v-if="store.document.dirty" class="pb-2 text-danger/90">
        {{ trans('designer.templateLibrary.dirtyWarning') }}
      </p>
      <p v-if="loading" class="py-4 text-center text-ink-dim">
        {{ trans('designer.templateLibrary.loading') }}
      </p>
      <template v-else>
        <section
          v-for="section in catalog.sections"
          :key="section.providerId"
          class="pb-3"
        >
          <h4 class="pb-1 text-[11px] font-semibold text-ink-dim">
            {{ section.title }}
          </h4>
          <button
            v-for="entry in section.entries"
            :key="entry.id"
            class="flex w-full flex-col gap-0.5 rounded-sm px-2 py-1.5 text-left text-ink hover:bg-accent hover:text-white"
            @click="selectEntry(entry)"
          >
            <span>{{ entry.name }}</span>
            <span v-if="entry.description" class="text-[11px] opacity-70">
              {{ entry.description }}
            </span>
          </button>
        </section>
        <p
          v-for="failure in catalog.failures"
          :key="failure.providerId"
          class="pb-1 text-danger/90"
        >
          {{
            trans('designer.templateLibrary.providerFailed', {
              title: failure.title,
            })
          }}
        </p>
        <p
          v-if="
            catalog.sections.every((section) => section.entries.length === 0) &&
            catalog.failures.length === 0
          "
          class="py-4 text-center text-ink-dim"
        >
          {{ trans('designer.templateLibrary.empty') }}
        </p>
      </template>
    </div>
  </base-dialog>
</template>
