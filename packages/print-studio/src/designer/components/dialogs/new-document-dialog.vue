<script setup lang="ts">
import { BaseDialog } from '../../../components/base-dialog'
import { trans } from '../../../locales/runtime'
import { useEditorContext } from '../../context/editor-context'

const ctx = useEditorContext()
const store = ctx.store()

function cancel(): void {
  store.ui.closeDialog()
}

function confirm(): void {
  void ctx.commands.dispatch('document.create')
}
</script>

<template>
  <base-dialog
    :visible="store.ui.activeDialog.name === 'new-document'"
    :title="trans('designer.builtins.newDocumentTitle')"
    :width="400"
    :confirm-btn="{
      content: trans('designer.newDocumentDialog.confirmButton'),
      theme: 'danger',
    }"
    @confirm="confirm"
    @close="cancel"
  >
    {{ trans('designer.newDocumentDialog.confirmMessage') }}
  </base-dialog>
</template>
