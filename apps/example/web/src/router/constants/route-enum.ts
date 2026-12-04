export enum CoreRouteNameEnum {
  Home = 'home',
  NotFound = 'not-found',
  Orders = 'orders',
  Reports = 'reports',
  Templates = 'templates',
}

export enum CoreRoutePathEnum {
  Home = '/',
  NotFound = '/:pathMatch(.*)*',
  Orders = '/orders',
  Reports = '/reports',
  Templates = '/templates',
}
