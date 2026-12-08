import type { RouteRecordRaw } from 'vue-router'

import {
  CoreRouteNameEnum,
  CoreRoutePathEnum,
} from '@/router/constants/route-enum'

const routes: RouteRecordRaw[] = [
  {
    component: () => import('@/pages/printing/template-page.vue'),
    meta: {
      icon: 'print',
      sequence: 3,
      title: '打印模板',
    },
    name: CoreRouteNameEnum.Templates,
    path: CoreRoutePathEnum.Templates,
  },
  {
    component: () => import('@/pages/printing/desktop-update-page.vue'),
    meta: {
      icon: 'download',
      sequence: 4,
      title: '客户端离线升级',
    },
    name: CoreRouteNameEnum.DesktopUpdate,
    path: CoreRoutePathEnum.DesktopUpdate,
  },
]

export default routes
