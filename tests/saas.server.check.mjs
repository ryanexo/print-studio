import assert from 'node:assert/strict'
import { once } from 'node:events'
import { after, before, test } from 'node:test'

import { createJobProcessor } from '../apps/saas-server/src/application/jobs.ts'
import { openDatabase } from '../apps/saas-server/src/storage/sqlite.ts'
import { createHttpServer } from '../apps/saas-server/src/transport/http.ts'

let database
let jobs
let server
let base
let firstCookie
let secondCookie
let otherTenantCookie

const fixture = {
  name: 'Invoice',
  pages: [{ elements: [], id: 'page' }],
  version: '1.0',
}
const uuidV7 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

async function request(path, cookie, options = {}) {
  const headers = { ...(cookie ? { Cookie: cookie } : {}), ...options.headers }
  if (options.body) {
    headers['Content-Type'] = 'application/json'
  }
  return fetch(`${base}${path}`, { ...options, headers })
}

async function login(tenant, login) {
  const response = await request('/api/session', null, {
    body: JSON.stringify({ login, password: 'correct-horse-battery', tenant }),
    method: 'POST',
  })
  assert.equal(response.status, 200)
  return response.headers.get('set-cookie').split(';')[0]
}

before(async () => {
  database = openDatabase(':memory:')
  database.createUser('tenant-a', 'alice', 'correct-horse-battery')
  database.createUser('tenant-a', 'bob', 'correct-horse-battery')
  database.createUser('tenant-b', 'alice', 'correct-horse-battery')
  jobs = createJobProcessor(database, {
    async close() {},
    async render(format, payload) {
      return {
        bytes: Buffer.from(`${format}:${payload.document.name}`),
        warnings: [],
      }
    },
  })
  server = createHttpServer({
    config: {
      features: { exports: true, templates: true, workspace: true },
      jobLifetimeMs: 60000,
    },
    database,
    handlers: [
      async (_request, response, path, method, owner) => {
        if (path !== '/api/custom' || method !== 'GET') {
          return false
        }
        response.writeHead(200, { 'Content-Type': 'application/json' })
        response.end(JSON.stringify({ tenant: owner.tenantId }))
        return true
      },
    ],
    jobs,
    webRoot: 'dist/web',
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  base = `http://127.0.0.1:${server.address().port}`
  firstCookie = await login('tenant-a', 'alice')
  secondCookie = await login('tenant-a', 'bob')
  otherTenantCookie = await login('tenant-b', 'alice')
})

after(async () => {
  await new Promise((resolve) => server.close(resolve))
  await jobs.close()
  database.close()
})

test('registered API handlers receive the authenticated owner', async () => {
  const session = await request('/api/session', firstCookie)
  const sessionPayload = await session.json()
  assert.match(sessionPayload.user.userId, uuidV7)
  const unauthenticated = await request('/api/custom')
  assert.equal(unauthenticated.status, 401)
  const response = await request('/api/custom', firstCookie)
  assert.deepEqual(await response.json(), { tenant: 'tenant-a' })
})

test('serves the standalone designer without injecting SaaS configuration', async () => {
  const response = await request('/', null)
  assert.equal(response.status, 200)
  const html = await response.text()
  assert.doesNotMatch(html, /__PRINT_STUDIO_SAAS__/)
})

test('workspace is user and tenant scoped and rejects stale updates', async () => {
  const unauthenticated = await request('/api/workspace')
  assert.equal(unauthenticated.status, 401)
  const save = await request('/api/workspace', firstCookie, {
    body: JSON.stringify({ document: fixture, revision: 0 }),
    method: 'PUT',
  })
  assert.equal(save.status, 200)
  const savePayload = await save.json()
  assert.equal(savePayload.revision, 1)
  const stale = await request('/api/workspace', firstCookie, {
    body: JSON.stringify({
      document: { ...fixture, name: 'stale' },
      revision: 0,
    }),
    method: 'PUT',
  })
  assert.equal(stale.status, 409)
  for (const cookie of [secondCookie, otherTenantCookie]) {
    const response = await request('/api/workspace', cookie)
    const responsePayload = await response.json()
    assert.equal(responsePayload.workspace, null)
  }
  const response = await request('/api/workspace', firstCookie)
  const { workspace } = await response.json()
  assert.equal(workspace.document.name, 'Invoice')
  assert.equal(workspace.document.parserVersion, '1.0.0')
  const unsupported = await request('/api/workspace', firstCookie, {
    body: JSON.stringify({
      document: { ...fixture, parserVersion: '2.0.0' },
      revision: 1,
    }),
    method: 'PUT',
  })
  assert.equal(unsupported.status, 400)
})

test('templates support creation, revisions, deletion and owner isolation', async () => {
  const create = await request('/api/templates', firstCookie, {
    body: JSON.stringify(fixture),
    method: 'POST',
  })
  assert.equal(create.status, 201)
  const { template } = await create.json()
  assert.match(template.id, uuidV7)
  assert.equal(template.document.parserVersion, '1.0.0')
  for (const cookie of [secondCookie, otherTenantCookie]) {
    const list = await request('/api/templates', cookie)
    const listPayload = await list.json()
    assert.deepEqual(listPayload.templates, [])
    const denied = await request(`/api/templates/${template.id}`, cookie)
    assert.equal(denied.status, 404)
  }
  const update = await request(`/api/templates/${template.id}`, firstCookie, {
    body: JSON.stringify({
      document: { ...fixture, name: 'Updated' },
      revision: 1,
    }),
    method: 'PUT',
  })
  const updatePayload = await update.json()
  assert.equal(updatePayload.template.revision, 2)
  const stale = await request(`/api/templates/${template.id}`, firstCookie, {
    body: JSON.stringify({ revision: 1 }),
    method: 'DELETE',
  })
  assert.equal(stale.status, 409)
  const deleted = await request(`/api/templates/${template.id}`, firstCookie, {
    body: JSON.stringify({ revision: 2 }),
    method: 'DELETE',
  })
  assert.equal(deleted.status, 200)
})

test('export jobs and preferences are private and files can be downloaded', async () => {
  const preference = await request('/api/preferences/theme', firstCookie, {
    body: JSON.stringify({ value: 'dark' }),
    method: 'PUT',
  })
  assert.equal(preference.status, 200)
  const otherPreferences = await request('/api/preferences', secondCookie)
  const otherPreferencesPayload = await otherPreferences.json()
  assert.deepEqual(otherPreferencesPayload.preferences, {})
  const submit = await request('/api/exports', firstCookie, {
    body: JSON.stringify({ document: fixture, format: 'html' }),
    method: 'POST',
  })
  assert.equal(submit.status, 202)
  const { job } = await submit.json()
  assert.match(job.id, uuidV7)
  const denied = await request(`/api/exports/${job.id}/file`, otherTenantCookie)
  assert.equal(denied.status, 404)
  await jobs.wake()
  const status = await request(`/api/exports/${job.id}`, firstCookie)
  const statusPayload = await status.json()
  assert.equal(statusPayload.job.status, 'completed')
  const file = await request(`/api/exports/${job.id}/file`, firstCookie)
  assert.equal(await file.text(), 'html:Invoice')
})

test('mutation rejects cross-site requests', async () => {
  const response = await request('/api/workspace', firstCookie, {
    body: JSON.stringify({ document: fixture, revision: 1 }),
    headers: { Origin: 'https://attacker.example' },
    method: 'PUT',
  })
  assert.equal(response.status, 403)
})
