<script setup lang="ts">
// The application shell adapts the side layout from TDesign Vue Next Starter (MIT).
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'

const route = useRoute()
const router = useRouter()
const active = computed(() =>
  route.path.startsWith('/templates') ? '/templates' : route.path,
)
function navigate(value: number | string) {
  void router.push(String(value))
}
const menu = [
  { icon: '▤', label: '生产订单', value: '/orders' },
  { icon: '▥', label: '生产订单报表', value: '/reports' },
  { icon: '▧', label: '打印模板', value: '/templates' },
]
</script>
<template>
  <t-layout class="shell">
    <t-aside class="sidebar">
      <div class="brand">
        <span class="brand-mark">P</span>
        <div>
          <strong>Print Studio</strong>
          <small>生产打印工作台</small>
        </div>
      </div>
      <div class="nav-label">业务工作台</div>
      <t-menu class="app-menu" theme="dark" :value="active" @change="navigate">
        <t-menu-item v-for="item in menu" :key="item.value" :value="item.value">
          <span class="nav-icon">{{ item.icon }}</span>
          {{ item.label }}
        </t-menu-item>
      </t-menu>
      <div class="sidebar-foot">
        <span class="status-dot"></span>
        示例环境
        <span class="version">v1.0</span>
      </div>
    </t-aside>
    <t-layout class="main">
      <t-header class="topbar">
        <span class="topbar-path">
          工作台
          <span>/</span>
          <b>{{ route.meta.title }}</b>
        </span>
        <div class="operator">
          <span class="avatar">管</span>
          <span>生产管理员</span>
        </div>
      </t-header>
      <t-content class="content"><router-view /></t-content>
    </t-layout>
  </t-layout>
</template>
