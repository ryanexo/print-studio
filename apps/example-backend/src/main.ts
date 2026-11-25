import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { loadEnvFile } from 'node:process'
import { fileURLToPath } from 'node:url'

import { createApplication } from '@/application/services'

import { createHttpApp } from './http/app'
import { createReportTemplate } from './infrastructure/demo-data'
import { createMemoryRepositories } from './infrastructure/memory-repositories'

const envFile = fileURLToPath(new URL('../../../.env', import.meta.url))
if (existsSync(envFile)) {
  loadEnvFile(envFile)
}

const application = createApplication({
  ...createMemoryRepositories(),
  createDefaultDocument: createReportTemplate,
  createId: () => `template-${randomUUID()}`,
  now: () => new Date().toISOString().slice(0, 16).replace('T', ' '),
})
const staticDirectory = fileURLToPath(
  new URL('../../example-frontend/dist', import.meta.url),
)
const port = Number(process.env.EXAMPLE_API_PORT ?? 14310)
const app = createHttpApp(application, staticDirectory)
app.listen(port, '127.0.0.1', (error?: Error) => {
  if (error) {
    console.error(`Example API could not listen on 127.0.0.1:${port}:`, error)
    process.exitCode = 1
    return
  }
  console.log(`Example API listening on http://127.0.0.1:${port}`)
})
