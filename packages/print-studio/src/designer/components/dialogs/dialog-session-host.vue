<script setup lang="ts">
import type { DialogName } from '../../stores/types'

import { useEditorContext } from '../../context/editor-context'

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
