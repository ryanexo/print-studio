import type { RouteRecordRaw } from 'vue-router'

import NotFound from '@/pages/core/fallback/not-found.vue'
import AppLayout from '@/pages/core/layout/app-layout.vue'
import {
  CoreRouteNameEnum,
  CoreRoutePathEnum,
} from '@/router/constants/route-enum'

const routes: RouteRecordRaw[] = [
  {
    component: NotFound,
    meta: {
      hiddenInMenu: true,
      title: '页面不存在',
    },
    name: CoreRouteNameEnum.NotFound,
    path: CoreRoutePathEnum.NotFound,
  },
  {
    children: [],
    component: AppLayout,
    meta: {
      hiddenInMenu: true,
      title: '主页',
    },
    name: CoreRouteNameEnum.Home,
    path: CoreRoutePathEnum.Home,
    redirect: { path: CoreRoutePathEnum.Orders },
  },
]

export default routes
