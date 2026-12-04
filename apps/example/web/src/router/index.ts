import type { RouteRecordRaw } from 'vue-router'

import { createRouter, createWebHistory } from 'vue-router'

import { CoreRouteNameEnum } from '@/router/constants/route-enum'
import { registerNavigationProgress } from '@/router/guards/navigation-progress'
import builtinRoutes from '@/router/routes/core'

function sortRoutes(
  routes: RouteRecordRaw[],
  parentPath = '',
): RouteRecordRaw[] {
  return routes
    .map((route) => {
      const path = route.path.startsWith('/')
        ? route.path
        : `${parentPath.replace(/\/$/, '')}/${route.path}`
      return route.children
        ? { ...route, children: sortRoutes(route.children, path), path }
        : { ...route, path }
    })
    .sort(
      (left, right) =>
        Number(left.meta?.sequence ?? 0) - Number(right.meta?.sequence ?? 0),
    )
}

const routeModules = import.meta.glob<RouteRecordRaw[]>(
  ['./routes/*.ts', '!./routes/core.ts'],
  { eager: true, import: 'default' },
)
const featureRoutes = sortRoutes(Object.values(routeModules).flat())

export const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: builtinRoutes.map((route) =>
    route.name === CoreRouteNameEnum.Home
      ? { ...route, children: featureRoutes }
      : route,
  ),
  scrollBehavior: (to, _, savedPosition) => {
    if (savedPosition) {
      return savedPosition
    }
    return to.hash ? { behavior: 'smooth', el: to.hash } : { left: 0, top: 0 }
  },
})

registerNavigationProgress(router)
