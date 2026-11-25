<script setup lang="ts">
withDefaults(defineProps<{ description?: string; title: string }>(), {
  description: '',
})
</script>

<template>
  <div class="client__card-heading">
    <div>
      <h2>{{ title }}</h2>
      <p v-if="description" class="client__card-description">
        {{ description }}
      </p>
    </div>
    <slot />
  </div>
</template>
