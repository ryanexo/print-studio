<script setup lang="ts">
import { trans } from '@printstack/print-studio'

import { useWorkspaceContext } from '../composables/workspace-context'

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
    class="example-dialog example-editor fixed inset-0 flex flex-col"
  >
    <div class="example-dialog__header flex items-center">
      <div>
        <strong>{{ editorTitle }}</strong>
        <span>{{ trans('example.editor.subtitle') }}</span>
      </div>
      <label
        v-if="!designerLoading"
        class="example-editor__name flex items-center"
      >
        {{ trans('example.editor.templateNameLabel') }}
        <input v-model="editorName" />
      </label>
      <button
        class="example-dialog__close"
        type="button"
        :aria-label="trans('example.common.close')"
        @click="closeTemplateEditor"
      >
        ×
      </button>
    </div>
    <div
      ref="editorContainer"
      class="example-editor__host flex-1 min-h-0"
    ></div>
    <div
      v-if="designerLoading"
      class="example-dialog__loading absolute grid place-items-center"
    >
      {{ trans('example.editor.loading') }}
    </div>
  </div>
</template>
