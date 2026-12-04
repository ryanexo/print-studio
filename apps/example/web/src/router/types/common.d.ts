import 'vue-router'

declare module 'vue-router' {
  interface RouteMeta {
    externalUrl?: string
    hiddenInMenu?: boolean
    icon?: string
    parent?: string
    query?: Record<string, string | string[]>
    sequence?: number
    title?: string
  }
}
