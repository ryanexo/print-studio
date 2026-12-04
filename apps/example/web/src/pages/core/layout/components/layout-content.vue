<script setup lang="ts"></script>

<template>
  <main class="p-6">
    <router-view>
      <template #default="{ Component, route }">
        <transition appear name="fade-slide" mode="out-in">
          <component :is="Component" :key="route.fullPath" />
        </transition>
      </template>
    </router-view>
  </main>
</template>
