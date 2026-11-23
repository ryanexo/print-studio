import type { IncomingMessage, ServerResponse } from 'node:http'

import type {
  JobProcessor,
  Owner,
  SaasStore,
  ServerConfig,
} from '../../domain/types.ts'

import { documentValue, HttpError, readJson, sendJson } from '../shared.ts'

export function createExportsHandler({
  config,
  database,
  jobs,
}: {
  config: ServerConfig
  database: SaasStore
  jobs: JobProcessor
}) {
  async function handleExports(
    request: IncomingMessage,
    response: ServerResponse,
    path: string,
    method: string,
    owner: Owner,
  ) {
    if (
      path === '/api/exports' &&
      method === 'POST' &&
      config.features.exports
    ) {
      const body = await readJson(request)
      if (body?.format !== 'html' && body?.format !== 'pdf') {
        throw new HttpError(400, 'Unsupported export format')
      }
      if (
        body.input !== undefined &&
        (!body.input ||
          typeof body.input !== 'object' ||
          Array.isArray(body.input))
      ) {
        throw new HttpError(400, 'Invalid print input')
      }
      const job = database.createJob(
        owner,
        body.format,
        {
          document: documentValue(body.document),
          input: body.input as Record<string, unknown> | undefined,
        },
        config.jobLifetimeMs,
      )
      void jobs.wake()
      sendJson(response, 202, { job })
      return true
    }
    const jobMatch = /^\/api\/exports\/([0-9a-f-]+)(\/file)?$/.exec(path)
    if (jobMatch && config.features.exports) {
      const id = jobMatch[1]
      const job = database.getJob(owner, id)
      if (!job) {
        throw new HttpError(404, 'Export not found')
      }
      if (method === 'GET' && jobMatch[2]) {
        const result = database.getJobResult(owner, id)
        if (!result) {
          throw new HttpError(409, 'Export is not ready')
        }
        response.writeHead(200, {
          'Cache-Control': 'no-store',
          'Content-Disposition': `attachment; filename="export.${result.format}"`,
          'Content-Type':
            result.format === 'pdf'
              ? 'application/pdf'
              : 'text/html; charset=utf-8',
          'X-Content-Type-Options': 'nosniff',
        })
        response.end(Buffer.from(result.result))
        return true
      }
      if (method === 'GET') {
        sendJson(response, 200, { job })
        return true
      }
      if (method === 'DELETE' && !jobMatch[2]) {
        jobs.cancel(owner, id)
        sendJson(response, 200, { job: database.getJob(owner, id) })
        return true
      }
    }
    return false
  }

  return handleExports
}
