import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'

import { createApplication } from './application/services'
import { createHttpApp } from './http/app'
import { createReportTemplate } from './infrastructure/demo-data'
import { createMemoryRepositories } from './infrastructure/memory-repositories'

const application = createApplication({
  ...createMemoryRepositories(),
  createDefaultDocument: createReportTemplate,
  createId: () => `template-${randomUUID()}`,
  now: () => new Date().toISOString().slice(0, 16).replace('T', ' '),
})
const staticDirectory = fileURLToPath(new URL('../../dist', import.meta.url))
const port = Number(process.env.EXAMPLE_API_PORT ?? 4310)
const app = createHttpApp(application, staticDirectory)
app.listen(port, '127.0.0.1', () => {
  console.log(`Example API listening on http://127.0.0.1:${port}`)
})
