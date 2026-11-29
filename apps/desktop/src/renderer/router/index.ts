import { createMemoryHistory, createRouter } from 'vue-router'

import ConfigurationPanel from '../pages/configuration/index.vue'
import ConnectionPanel from '../pages/connection/index.vue'
import HistoryPage from '../pages/jobs/history-page.vue'
import QueuePage from '../pages/jobs/queue-page.vue'
import LogsPanel from '../pages/logs/index.vue'
import OverviewPanel from '../pages/overview/index.vue'
import PrintersPanel from '../pages/printers/index.vue'

/** 工作区页面的路由标识。 */
export type WorkspaceRoute =
  | 'configuration'
  | 'connection'
  | 'history'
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
      { path: '/jobs', redirect: { name: 'queue' } },
      { component: QueuePage, name: 'queue', path: '/jobs/queue' },
      { component: HistoryPage, name: 'history', path: '/jobs/history' },
    ],
  })
}
