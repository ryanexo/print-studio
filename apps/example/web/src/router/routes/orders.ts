import type { RouteRecordRaw } from 'vue-router'

import {
  CoreRouteNameEnum,
  CoreRoutePathEnum,
} from '@/router/constants/route-enum'

const routes: RouteRecordRaw[] = [
  {
    component: () => import('@/pages/orders/orders-page.vue'),
    meta: {
      icon: 'root-list',
      sequence: 1,
      title: '生产订单',
    },
    name: CoreRouteNameEnum.Orders,
    path: CoreRoutePathEnum.Orders,
  },
  {
    component: () => import('@/pages/orders/report-page.vue'),
    meta: {
      icon: 'chart-bar',
      sequence: 2,
      title: '订单报表',
    },
    name: CoreRouteNameEnum.Reports,
    path: CoreRoutePathEnum.Reports,
  },
]

export default routes
