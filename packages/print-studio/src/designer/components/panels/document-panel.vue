<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import type { SFormSchema, SFormValues } from '../../../components/s-form'

import { trans } from '../../../locales/runtime'
import { useEditorContext } from '../../context/editor-context'
import DesignerForm from '../forms/designer-form.vue'
import FormBlock from '../ui/form-block.vue'
import PanelFrame from '../ui/panel-frame.vue'

/** 文档名称与当前页摘要，作为独立停靠面板注册。 */
const ctx = useEditorContext()
const { commands } = ctx
const store = ctx.store()
const activePage = computed(() => store.page.active)
const nameValues = ref<SFormValues>({ name: '' })
const nameSchema = computed<SFormSchema>(() => {
  return [
    {
      field: 'name',
      label: trans('designer.controlPanel.nameLabel'),
      props: {
        onBlur: function () {
          commands.invoke(
            'document.rename',
            String(nameValues.value.name ?? ''),
          )
        },
      },
      type: 'input',
    },
  ]
})

function round(value: number): number {
  return Math.round(value * 100) / 100
}

watch(
  () => {
    return store.document.data.name
  },
  (name) => {
    nameValues.value = { name }
  },
  { immediate: true },
)
</script>

<template>
  <panel-frame
    panel-id="document"
    :title="trans('designer.controlPanel.documentSection')"
  >
    <section class="shrink-0 bg-panel-2 p-2">
      <form-block
        variant="inspector"
        :title="trans('designer.controlPanel.documentInfo')"
      >
        <designer-form v-model="nameValues" :schema="nameSchema" />
        <dl class="mt-2 flex flex-col gap-2 text-xs leading-5">
          <div class="flex min-w-0 items-start">
            <dt class="w-20 shrink-0 pr-3 text-right text-ink-dim">
              {{ trans('designer.controlPanel.currentPageLabel') }}
            </dt>
            <dd class="min-w-0 flex-1">
              <span class="block truncate text-ink" :title="activePage.name">
                {{ activePage.name }}
              </span>
              <span
                class="block text-caption leading-4 text-ink-dim tabular-nums"
              >
                {{
                  trans('designer.controlPanel.pageDimensions', {
                    width: round(activePage.width),
                    height: round(activePage.height),
                  })
                }}
              </span>
            </dd>
          </div>
          <div class="flex min-w-0 items-start">
            <dt class="w-20 shrink-0 pr-3 text-right text-ink-dim">
              {{ trans('designer.controlPanel.pagesLabel') }}
            </dt>
            <dd class="min-w-0 flex-1 text-ink tabular-nums">
              {{
                trans('designer.controlPanel.pageCount', {
                  count: store.page.list.length,
                })
              }}
            </dd>
          </div>
        </dl>
      </form-block>
    </section>
  </panel-frame>
</template>
