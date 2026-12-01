import type { App } from 'vue'

import { createRouter, createWebHistory } from 'vue-router'

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', redirect: '/orders' },
    {
      component: () => import('../features/orders/OrdersPage.vue'),
      meta: { title: '生产订单' },
      name: 'orders',
      path: '/orders',
    },
    {
      component: () => import('../features/orders/ReportPage.vue'),
      meta: { title: '生产订单报表' },
      name: 'reports',
      path: '/reports',
    },
    {
      component: () => import('../features/printing/TemplatePage.vue'),
      meta: { title: '打印模板' },
      name: 'templates',
      path: '/templates',
    },
  ],
})

export function installRouter(app: App) {
  app.use(router)
}
