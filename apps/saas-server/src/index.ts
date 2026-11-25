import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

import { createJobProcessor } from '@/application/jobs.ts'

import { createRenderer } from './infrastructure/renderer.ts'
import { openDatabase } from './storage/sqlite.ts'
import { createHttpServer } from './transport/http.ts'

const root = resolve(import.meta.dirname, '../../..')
const webRoot = process.env.PRINTER_WEB_ROOT
  ? resolve(process.env.PRINTER_WEB_ROOT)
  : resolve(root, 'dist/web')
const databasePath =
  process.env.PRINTER_DATABASE ?? resolve(root, '.saas-data', 'printer.sqlite')
const config = {
  features: {
    exports: process.env.PRINTER_ENABLE_EXPORTS !== 'false',
    templates: process.env.PRINTER_ENABLE_TEMPLATES !== 'false',
    workspace: process.env.PRINTER_ENABLE_WORKSPACE !== 'false',
  },
  jobLifetimeMs: Number(
    process.env.PRINTER_EXPORT_LIFETIME_MS ?? 60 * 60 * 1000,
  ),
  origin: process.env.PRINTER_ORIGIN || undefined,
  secureCookies: process.env.NODE_ENV === 'production',
}

if (!existsSync(webRoot)) {
  throw new Error(
    `Web root does not exist: ${webRoot}. Run pnpm web:build first.`,
  )
}

const database = openDatabase(databasePath)
if (!config.features.exports) {
  database.failPendingJobs()
}
const renderer = config.features.exports
  ? await createRenderer(resolve(root, 'dist/server-render'), {
      allowedOrigins: (process.env.PRINTER_RENDER_ALLOWED_ORIGINS ?? '')
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean),
      executablePath: process.env.PRINTER_CHROMIUM_PATH,
    })
  : {
      async close() {
        return
      },
      async render() {
        throw new Error('Server export is disabled')
      },
    }
const jobs = createJobProcessor(database, renderer)
const server = createHttpServer({ config, database, jobs, webRoot })
const port = Number(process.env.PORT ?? 5188)
const host = process.env.HOST ?? '127.0.0.1'

server.listen(port, host, () => {
  console.log(`Print Studio SaaS listening on http://${host}:${port}`)
})

async function shutdown() {
  server.close()
  await jobs.close()
  database.close()
}

process.once('SIGINT', () => void shutdown())
process.once('SIGTERM', () => void shutdown())
