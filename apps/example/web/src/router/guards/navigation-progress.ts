import type { RouteLocationNormalized, Router } from 'vue-router'

import NProgress from 'nprogress'

export function registerNavigationProgress(router: Router): void {
  NProgress.configure({ speed: 500, trickle: true, trickleSpeed: 200 })
  let pendingRoute: RouteLocationNormalized | undefined

  function finish(to: RouteLocationNormalized) {
    if (to === pendingRoute) {
      pendingRoute = undefined
      NProgress.done()
    }
  }

  router.beforeEach((to) => {
    pendingRoute = to
    NProgress.start()
  })
  router.afterEach(finish)
  router.onError((_, to) => finish(to))
}
