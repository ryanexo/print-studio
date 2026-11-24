import type { IncomingMessage, ServerResponse } from 'node:http'

import type { Owner, SaasStore, ServerConfig } from '../../domain/types.ts'

import {
  documentValue,
  HttpError,
  readJson,
  revisionValue,
  sendJson,
} from '../shared.ts'

export function createTemplatesHandler({
  config,
  database,
}: {
  config: ServerConfig
  database: SaasStore
}) {
  async function handleTemplates(
    request: IncomingMessage,
    response: ServerResponse,
    path: string,
    method: string,
    owner: Owner,
  ) {
    if (path === '/api/templates' && config.features.templates) {
      if (method === 'GET') {
        sendJson(response, 200, { templates: database.listTemplates(owner) })
        return true
      }
      if (method === 'POST') {
        const body = await readJson(request)
        sendJson(response, 201, {
          template: database.createTemplate(
            owner,
            documentValue(body?.document ?? body),
          ),
        })
        return true
      }
    }
    const templateMatch = /^\/api\/templates\/([0-9a-f-]+)$/.exec(path)
    if (templateMatch && config.features.templates) {
      const id = templateMatch[1]
      const existing = database.getTemplate(owner, id)
      if (!existing) {
        throw new HttpError(404, 'Template not found')
      }
      if (method === 'GET') {
        sendJson(response, 200, { template: existing })
        return true
      }
      if (method === 'PUT' || method === 'DELETE') {
        const body = await readJson(request)
        const revision = revisionValue(body?.revision)
        const updated =
          method === 'PUT'
            ? database.updateTemplate(
                owner,
                id,
                revision,
                documentValue(body?.document),
              )
            : database.deleteTemplate(owner, id, revision)
        if (!updated) {
          throw new HttpError(409, 'Template was changed by another session')
        }
        sendJson(response, 200, { template: updated })
        return true
      }
    }
    return false
  }

  return handleTemplates
}
