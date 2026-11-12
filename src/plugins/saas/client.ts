import type {
  SaasClient,
  SaasClientOptions,
  SaasConfiguration,
  SaasExportJob,
  SaasTemplateRecord,
  SaasWorkspaceRecord,
  SaasWorkspaceSave,
} from './types'

import { SaasHttpError } from './errors'

export { SaasHttpError } from './errors'

export function createSaasHttpClient(
  options: SaasClientOptions = {},
): SaasClient {
  const fetcher: typeof fetch = (...args) => {
    const fetcher = options.fetcher ?? globalThis.fetch
    if (!fetcher) {
      throw new Error('A fetch implementation is required for SaaS requests')
    }
    return fetcher(...args)
  }
  const baseUrl = options.baseUrl ?? ''
  const credentials = options.credentials ?? 'include'
  const paths = {
    config: '/api/config',
    exports: '/api/exports',
    preferences: '/api/preferences',
    session: '/api/session',
    templates: '/api/templates',
    workspace: '/api/workspace',
    ...options.paths,
  }

  async function resolveHeaders(): Promise<HeadersInit> {
    if (!options.headers) {
      return {}
    }
    if (typeof options.headers === 'function') {
      return options.headers()
    }
    return options.headers
  }

  async function requestResponse(
    path: string,
    init?: RequestInit,
    accept = 'application/json',
  ): Promise<Response> {
    const headers = new Headers(await resolveHeaders())
    if (!headers.has('Accept')) {
      headers.set('Accept', accept)
    }
    new Headers(init?.headers).forEach((value, name) =>
      headers.set(name, value),
    )
    const response = await fetcher(`${baseUrl}${path}`, {
      credentials,
      ...init,
      headers,
    })
    if (!response.ok) {
      let message = `SaaS request failed: ${response.status}`
      try {
        const payload = (await response.json()) as { error?: string }
        message = payload.error ?? message
      } catch {
        // Keep the HTTP status when the response is not JSON.
      }
      const error = new SaasHttpError(response.status, message)
      throw error
    }
    return response
  }

  async function request<T>(path: string, init?: RequestInit): Promise<T> {
    const response = await requestResponse(path, init)
    return (await response.json()) as T
  }

  function json(method: string, body: unknown): RequestInit {
    return {
      body: JSON.stringify(body),
      headers: { 'Content-Type': 'application/json' },
      method,
    }
  }

  return {
    async cancelExport(id) {
      await requestResponse(`${paths.exports}/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      })
    },
    async createTemplate(document) {
      const result = await request<{ template: SaasTemplateRecord }>(
        paths.templates,
        json('POST', { document }),
      )
      return result.template
    },
    async deleteTemplate(id, revision) {
      await requestResponse(
        `${paths.templates}/${encodeURIComponent(id)}`,
        json('DELETE', { revision }),
      )
    },
    async downloadExport(id) {
      const response = await requestResponse(
        `${paths.exports}/${encodeURIComponent(id)}/file`,
        undefined,
        '*/*',
      )
      return response.blob()
    },
    async getConfig() {
      return request<SaasConfiguration>(paths.config)
    },
    async getExport(id) {
      const result = await request<{ job: SaasExportJob }>(
        `${paths.exports}/${encodeURIComponent(id)}`,
      )
      return result.job
    },
    async getPreferences() {
      const result = await request<{ preferences: Record<string, string> }>(
        paths.preferences,
      )
      return result.preferences
    },
    async getSession() {
      return request(paths.session)
    },
    async getTemplate(id) {
      const result = await request<{ template: SaasTemplateRecord }>(
        `${paths.templates}/${encodeURIComponent(id)}`,
      )
      return result.template
    },
    async getWorkspace() {
      const result = await request<{ workspace: null | SaasWorkspaceRecord }>(
        paths.workspace,
      )
      return result.workspace
    },
    async listTemplates() {
      const result = await request<{ templates: SaasTemplateRecord[] }>(
        paths.templates,
      )
      return result.templates
    },
    async logout() {
      await requestResponse(paths.session, { method: 'DELETE' })
    },
    async saveWorkspace(revision, document) {
      return request<SaasWorkspaceSave>(
        paths.workspace,
        json('PUT', { document, revision }),
      )
    },
    async setPreference(key, value) {
      await requestResponse(
        `${paths.preferences}/${encodeURIComponent(key)}`,
        json('PUT', { value }),
      )
    },
    async submitExport(format, document, input) {
      const result = await request<{ job: SaasExportJob }>(
        paths.exports,
        json('POST', { document, format, input }),
      )
      return result.job
    },
    async updateTemplate(id, revision, document) {
      const result = await request<{ template: SaasTemplateRecord }>(
        `${paths.templates}/${encodeURIComponent(id)}`,
        json('PUT', { document, revision }),
      )
      return result.template
    },
  }
}
