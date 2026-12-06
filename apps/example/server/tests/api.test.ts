import type { Server } from 'node:http'

import { createDesigner } from '@printstack/print-studio'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { createApp } from '../src/app'

let server: Server
let base: string

beforeAll(async () => {
  server = createApp().listen(0, '127.0.0.1')
  await new Promise<void>((resolve) => server.once('listening', resolve))
  const address = server.address()
  if (!address || typeof address === 'string')
    throw new Error('Expected TCP address')
  base = `http://127.0.0.1:${address.port}/api`
})
afterAll(async () => {
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  )
})

async function json(path: string, init?: RequestInit) {
  const response = await fetch(`${base}${path}`, init)
  return { body: await response.json(), response }
}

describe('example API', () => {
  it('filters and paginates orders and computes report totals before pagination', async () => {
    const all = await json('/orders?pageSize=100')
    expect(all.body.total).toBeGreaterThanOrEqual(100)
    expect(all.body.items).toHaveLength(100)
    const detail = await json(`/orders/${all.body.items[0].id}`)
    expect(detail.body.details[0].barcode).toBeTruthy()
    const report = await json('/reports/orders?status=生产中&pageSize=2')
    expect(report.body.items).toHaveLength(2)
    expect(
      report.body.items.every(
        (item: { status: string }) => item.status === '生产中',
      ),
    ).toBe(true)
    expect(report.body.totals.orders).toBe(report.body.total)
    expect(report.body.totals.plannedQuantity).toBeGreaterThan(
      report.body.items[0].plannedQuantity,
    )
    expect((await json('/orders?page=0')).response.status).toBe(400)
    expect((await json('/orders/unknown')).response.status).toBe(404)
  })

  it.each(['/orders', '/reports/orders'])(
    'rejects invalid order statuses on %s',
    async (path) => {
      const result = await json(`${path}?status=invalid`)
      expect(result.response.status).toBe(400)
      expect(result.body).toEqual({ message: '订单状态无效' })
    },
  )

  it.each([
    ['POST', '/templates'],
    ['PUT', '/templates/contract'],
  ])('rejects non-object template bodies on %s %s', async (method, path) => {
    const result = await json(path, {
      body: '[]',
      headers: { 'content-type': 'application/json' },
      method,
    })
    expect(result.response.status).toBe(400)
    expect(result.body).toEqual({ message: '请求体必须为对象' })
  })

  it('creates, reads, updates and deletes a template', async () => {
    const options = (method: string, data: unknown): RequestInit => ({
      body: JSON.stringify(data),
      headers: { 'content-type': 'application/json' },
      method,
    })
    expect(
      (await json('/templates', options('POST', { document: {}, name: '' })))
        .response.status,
    ).toBe(400)
    const invalid = await json(
      '/templates',
      options('POST', { document: {}, name: '工单' }),
    )
    expect(invalid.response.status).toBe(400)
    const studio = createDesigner({ storage: false })
    const document = studio.document.data
    studio.dispose()
    const created = await json(
      '/templates',
      options('POST', { document, name: '工单' }),
    )
    expect(created.response.status).toBe(201)
    const id = created.body.id
    expect((await json(`/templates/${id}`)).body.document.pages).toHaveLength(1)
    const updated = await json(
      `/templates/${id}`,
      options('PUT', { document, name: '工单标签' }),
    )
    expect(updated.body.name).toBe('工单标签')
    const templates = (await json('/templates')).body
    expect(templates.map((item: { id: string }) => item.id)).toEqual(
      expect.arrayContaining(['contract', 'work-order', 'stock-in', id]),
    )
    expect(
      (await fetch(`${base}/templates/${id}`, { method: 'DELETE' })).status,
    ).toBe(204)
    expect((await json(`/templates/${id}`)).response.status).toBe(404)
  })
})
