import type { IncomingMessage, ServerResponse } from 'node:http'

import type { Owner, SaasStore, ServerConfig } from '../../domain/types.ts'

import { HttpError, readJson, sendJson } from '../shared.ts'

export function createPreferencesHandler({
  config,
  database,
}: {
  config: ServerConfig
  database: SaasStore
}) {
  async function handlePreferences(
    request: IncomingMessage,
    response: ServerResponse,
    path: string,
    method: string,
    owner: Owner,
  ) {
    if (
      path === '/api/preferences' &&
      method === 'GET' &&
      config.features.workspace
    ) {
      sendJson(response, 200, { preferences: database.getPreferences(owner) })
      return true
    }
    const preferenceMatch = /^\/api\/preferences\/([a-zA-Z0-9._:-]+)$/.exec(
      path,
    )
    if (preferenceMatch && method === 'PUT' && config.features.workspace) {
      const body = await readJson(request)
      if (typeof body?.value !== 'string' || body.value.length > 100000) {
        throw new HttpError(400, 'Invalid preference')
      }
      database.setPreference(owner, preferenceMatch[1], body.value)
      sendJson(response, 200, { ok: true })
      return true
    }
    return false
  }

  return handlePreferences
}
