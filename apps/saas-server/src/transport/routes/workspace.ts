import type { IncomingMessage, ServerResponse } from 'node:http'

import type { Owner, SaasStore, ServerConfig } from '../../domain/types.ts'

import {
  documentValue,
  HttpError,
  readJson,
  revisionValue,
  sendJson,
} from '../shared.ts'

export function createWorkspaceHandler({
  config,
  database,
}: {
  config: ServerConfig
  database: SaasStore
}) {
  async function handleWorkspace(
    request: IncomingMessage,
    response: ServerResponse,
    path: string,
    method: string,
    owner: Owner,
  ) {
    if (path === '/api/workspace' && config.features.workspace) {
      if (method === 'GET') {
        sendJson(response, 200, { workspace: database.getWorkspace(owner) })
        return true
      }
      if (method === 'PUT') {
        const body = await readJson(request)
        const saved = database.saveWorkspace(
          owner,
          revisionValue(body?.revision, true),
          documentValue(body?.document),
        )
        if (!saved) {
          throw new HttpError(409, 'Workspace was changed by another session')
        }
        sendJson(response, 200, saved)
        return true
      }
    }
    return false
  }

  return handleWorkspace
}
