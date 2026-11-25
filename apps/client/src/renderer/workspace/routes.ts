import { createMemoryHistory, createRouter } from 'vue-router'

import ConfigurationPanel from './components/panels/configuration-panel.vue'
import ConnectionPanel from './components/panels/connection-panel.vue'
import JobsPanel from './components/panels/jobs-panel.vue'
import LogsPanel from './components/panels/logs-panel.vue'
import OverviewPanel from './components/panels/overview-panel.vue'
import PrintersPanel from './components/panels/printers-panel.vue'

declare module 'vue-router' {
  interface RouteMeta {
    mode?: 'history' | 'jobs' | 'queue'
  }
}

/** 工作区页面及任务视图的路由标识。 */
export type WorkspaceRoute =
  | 'configuration'
  | 'connection'
  | 'history'
  | 'jobs'
  | 'logs'
  | 'overview'
  | 'printers'
  | 'queue'

/** 创建独立于窗口文件地址的工作区内存路由。 */
export function createWorkspaceRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', redirect: { name: 'overview' } },
      { component: OverviewPanel, name: 'overview', path: '/overview' },
      { component: ConnectionPanel, name: 'connection', path: '/connection' },
      {
        component: ConfigurationPanel,
        name: 'configuration',
        path: '/configuration',
      },
      { component: PrintersPanel, name: 'printers', path: '/printers' },
      { component: LogsPanel, name: 'logs', path: '/logs' },
      {
        component: JobsPanel,
        meta: { mode: 'jobs' },
        name: 'jobs',
        path: '/jobs',
      },
      {
        component: JobsPanel,
        meta: { mode: 'queue' },
        name: 'queue',
        path: '/jobs/queue',
      },
      {
        component: JobsPanel,
        meta: { mode: 'history' },
        name: 'history',
        path: '/jobs/history',
      },
    ],
  })
}
