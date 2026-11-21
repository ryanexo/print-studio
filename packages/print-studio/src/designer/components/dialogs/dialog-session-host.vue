<script setup lang="ts">
import type { DialogName } from '@/designer/stores/types'

import { useEditorContext } from '@/designer/context/editor-context'

const props = defineProps<{ name: DialogName }>()
const store = useEditorContext().store()
</script>

<template>
  <template
    v-for="session in store.ui.dialogSessions(props.name)"
    :key="session.id"
  >
    <slot :session="session" />
  </template>
</template>
