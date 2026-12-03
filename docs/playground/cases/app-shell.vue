<template>
  <div class="ps-app-shell">
    <slot />
  </div>
</template>

<style scoped>
.ps-app-shell {
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: auto;
}
</style>
