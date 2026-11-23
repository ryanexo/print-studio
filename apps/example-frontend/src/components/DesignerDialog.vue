<script setup lang="ts">
import { useWorkspaceContext } from '../composables/workspace-context'
import { trans } from '../locales'

const {
  closeTemplateEditor,
  designerLoading,
  editorContainer,
  editorName,
  editorTitle,
  editorVisible,
} = useWorkspaceContext()
</script>

<template>
  <div
    v-if="editorVisible"
    role="dialog"
    aria-modal="true"
    :aria-label="editorTitle"
    class="ps-example-dialog ps-example-editor fixed inset-0 flex flex-col"
  >
    <div class="ps-example-dialog__header flex items-center">
      <div>
        <strong>{{ editorTitle }}</strong>
        <span>{{ trans('editor.subtitle') }}</span>
      </div>
      <label
        v-if="!designerLoading"
        class="ps-example-editor__name flex items-center"
      >
        {{ trans('editor.templateNameLabel') }}
        <input v-model="editorName" />
      </label>
      <button
        class="ps-example-dialog__close"
        type="button"
        :aria-label="trans('common.close')"
        @click="closeTemplateEditor"
      >
        ×
      </button>
    </div>
    <div
      ref="editorContainer"
      data-test-part="example-editor__host"
      class="ps-example-editor__host flex-1 min-h-0"
    ></div>
    <div
      v-if="designerLoading"
      data-test-part="example-dialog__loading"
      class="ps-example-dialog__loading absolute grid place-items-center"
    >
      {{ trans('editor.loading') }}
    </div>
  </div>
</template>
