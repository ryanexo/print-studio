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
]

export default routes
