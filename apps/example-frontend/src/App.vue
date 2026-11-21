<script setup lang="ts">
import { computed, provide, watchEffect } from 'vue'

import DesignerDialog from './components/DesignerDialog.vue'
import PrintDialog from './components/PrintDialog.vue'
import { useWorkspace } from './composables/use-workspace'
import { workspaceKey } from './composables/workspace-context'
import { trans } from './locales'
import OrderPage from './pages/OrderPage.vue'
import TemplatePage from './pages/TemplatePage.vue'

const workspace = useWorkspace()
const { activePage, clearError, errorMessage, notice, selectPage } = workspace
const pageTitle = computed(() =>
  trans(activePage.value === 'templates' ? 'app.templates' : 'app.orders'),
)

provide(workspaceKey, workspace)

watchEffect(() => {
  document.title = trans('app.htmlTitle')
})
</script>
<template>
  <div class="example-app flex">
    <aside class="example-sidebar flex flex-col">
      <div class="example-sidebar__brand flex items-center">
        <div class="example-sidebar__brand-mark grid place-items-center">P</div>
        <div>
          <strong>Print Studio</strong>
          <span>{{ trans('app.subtitle') }}</span>
        </div>
      </div>
      <div class="example-sidebar__caption">
        {{ trans('app.systemMenu') }}
      </div>
      <button
        class="example-sidebar__item flex items-center w-full"
        :class="{ 'example-sidebar__item--active': activePage === 'templates' }"
        @click="selectPage('templates')"
      >
        <span class="example-sidebar__icon text-center">▤</span>
        {{ trans('app.templates') }}
      </button>
      <button
        class="example-sidebar__item flex items-center w-full"
        :class="{ 'example-sidebar__item--active': activePage === 'orders' }"
        @click="selectPage('orders')"
      >
        <span class="example-sidebar__icon text-center">▦</span>
        {{ trans('app.orders') }}
      </button>
      <div class="example-sidebar__footer flex items-center">
        <div class="example-sidebar__status-dot"></div>
        <span>{{ trans('app.localService') }}</span>
      </div>
    </aside>

    <main class="example-app__main flex-1 min-w-0">
      <header class="example-app__topbar flex items-center justify-between">
        <div>
          <div class="example-app__breadcrumb">
            {{ trans('app.system') }} /
            {{ pageTitle }}
          </div>
          <h1>
            {{ pageTitle }}
          </h1>
        </div>
        <div class="example-app__meta flex items-center">
          <span class="example-app__live-chip flex items-center">
            <i></i>
            {{ trans('app.demo') }}
          </span>
        </div>
      </header>

      <div
        v-if="notice"
        class="example-notice fixed example-notice--success"
        role="status"
      >
        {{ notice }}
      </div>
      <div
        v-if="errorMessage"
        class="example-notice fixed example-notice--error"
        role="alert"
      >
        {{ errorMessage }}
        <button
          type="button"
          :aria-label="trans('app.dismissError')"
          @click="clearError"
        >
          ×
        </button>
      </div>

      <TemplatePage v-if="activePage === 'templates'" />
      <OrderPage v-else />
    </main>

    <DesignerDialog />
    <PrintDialog />
  </div>
</template>
