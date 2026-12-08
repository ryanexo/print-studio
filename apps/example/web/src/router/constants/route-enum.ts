export enum CoreRouteNameEnum {
  DesktopUpdate = 'desktop-update',
  Home = 'home',
  NotFound = 'not-found',
  Orders = 'orders',
  Reports = 'reports',
  Templates = 'templates',
}

export enum CoreRoutePathEnum {
  DesktopUpdate = '/desktop-update',
  Home = '/',
  NotFound = '/:pathMatch(.*)*',
  Orders = '/orders',
  Reports = '/reports',
  Templates = '/templates',
}
