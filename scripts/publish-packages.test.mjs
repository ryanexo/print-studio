import assert from 'node:assert/strict'
import test from 'node:test'

import { releasePlan } from './publish-packages.mjs'

const manifest = {
  directory: 'protocol',
  name: '@printstack/protocol',
  version: '1.2.0',
}

function registry(status, metadata = {}) {
  return async () => ({
    json: async () => metadata,
    ok: status >= 200 && status < 300,
    status,
  })
}

test('plans unpublished packages and skips existing versions', async () => {
  assert.deepEqual(await releasePlan([manifest], registry(404)), [
    { ...manifest, tag: 'latest' },
  ])
  assert.deepEqual(
    await releasePlan(
      [manifest],
      registry(200, {
        'dist-tags': { latest: '1.2.0' },
        versions: { '1.2.0': {} },
      }),
    ),
    [],
  )
})

test('protects tags from older releases and separates prereleases', async () => {
  const metadata = {
    'dist-tags': { latest: '1.3.0', next: '2.0.0-beta.2' },
    versions: {},
  }
  await assert.rejects(
    releasePlan([manifest], registry(200, metadata)),
    /move latest backwards/,
  )
  await assert.rejects(
    releasePlan(
      [{ ...manifest, version: '2.0.0-beta.1' }],
      registry(200, metadata),
    ),
    /move next backwards/,
  )
  const plan = await releasePlan(
    [{ ...manifest, version: '2.0.0-beta.3' }],
    registry(200, metadata),
  )
  assert.equal(plan[0].tag, 'next')
})

test('fails closed for registry and metadata errors', async () => {
  await assert.rejects(releasePlan([manifest], registry(503)), /HTTP 503/)
  await assert.rejects(
    releasePlan([manifest], registry(200)),
    /Invalid registry metadata/,
  )
  await assert.rejects(
    releasePlan([manifest], async () => {
      throw new Error('offline')
    }),
    /offline/,
  )
  await assert.rejects(
    releasePlan([{ ...manifest, version: 'bad' }], registry(404)),
    /Invalid version/,
  )
})
