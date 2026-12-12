import { validate, version } from 'uuid'
import { beforeEach, describe, expect, it } from 'vitest'

import { registerBuiltinElements } from '../../elements'
import { buildSampleInput } from '../data-source'
import { createId, deserializeDocument } from '../document-model'
import { DesignerException } from '../errors'

beforeEach(() => {
  registerBuiltinElements()
})

describe('document IDs', () => {
  it('uses UUID v7 while preserving default and custom prefixes', () => {
    for (const prefix of ['id', 'page', 'panel-group', 'panel-column']) {
      const id = prefix === 'id' ? createId() : createId(prefix)
      expect(id.startsWith(`${prefix}-`)).toBe(true)
      const uuid = id.slice(prefix.length + 1)
      expect(validate(uuid)).toBe(true)
      expect(version(uuid)).toBe(7)
    }
  })

  it('creates unique IDs during rapid consecutive calls', () => {
    const ids = Array.from({ length: 1000 }, () => {
      return createId()
    })
    expect(new Set(ids).size).toBe(ids.length)
  })
})

describe('document deserialization', () => {
  it('preserves page positions across JSON reloads without mutating input', () => {
    const raw = { pages: [{ position: { x: 700.123, y: -2 } }] }
    const result = deserializeDocument(raw)
    expect(result.document.pages[0].position).toEqual({ x: 700.12, y: 0 })
    expect(raw.pages[0].position).toEqual({ x: 700.123, y: -2 })
    const reloaded = deserializeDocument(
      JSON.parse(JSON.stringify(result.document)),
    )
    expect(reloaded.document.pages[0].position).toEqual({ x: 700.12, y: 0 })
  })

  it.each([null, {}, { x: 1 }, { x: Infinity, y: 1 }, { x: 1, y: NaN }])(
    'falls back to automatic layout for invalid page position %j',
    (position) => {
      const result = deserializeDocument({ pages: [{ position }] })
      expect(result.document.pages[0].position).toBeUndefined()
    },
  )

  it('rejects invalid documents with domain errors', () => {
    for (const raw of [null, 'invalid', {}, { pages: [] }]) {
      expect(() => deserializeDocument(raw)).toThrow(DesignerException)
    }
  })

  it('normalizes pages, guides, nodes and bindings without changing input', () => {
    const raw = {
      pages: [
        {
          elements: [
            null,
            { type: 'unknown' },
            { type: 'unknown' },
            {
              bindings: { invalid: 2, text: 'title' },
              height: Infinity,
              id: 'text',
              props: { text: 'Content' },
              type: 'text',
              visible: false,
              x: 12,
            },
          ],
          guides: [null, {}, { orientation: 'other', position: Infinity }],
          height: NaN,
          id: 'page',
        },
        null,
      ],
    }
    const original = structuredClone(raw)
    const result = deserializeDocument(raw)

    expect(result.skippedTypes).toEqual(['unknown'])
    expect(result.document.name).toBe('未命名模板')
    expect(result.document.pages).toHaveLength(2)
    expect(result.document.pages[0]).toMatchObject({
      height: 297,
      id: 'page',
      name: '页面 1',
      width: 210,
    })
    expect(result.document.pages[0].guides[0]).toMatchObject({
      orientation: 'horizontal',
      position: 0,
    })
    expect(result.document.pages[0].elements).toHaveLength(1)
    expect(result.document.pages[0].elements[0]).toMatchObject({
      bindings: { text: 'title' },
      id: 'text',
      props: { text: 'Content' },
      visible: false,
      x: 12,
    })
    expect(raw).toEqual(original)
  })

  it('sanitizes invalid data source shapes before building sample input', () => {
    const { document } = deserializeDocument({
      dataSources: [
        null,
        { schema: [], type: 'object' },
        { key: 'items', type: 'invalid' },
        {
          key: 'items',
          schema: [null, { children: {}, name: 'details', type: 'object' }],
          type: 'array',
        },
        { key: 'items', type: 'string' },
        { key: 'code', sampleData: null, schema: {}, type: 'string' },
      ],
      pages: [{}],
    })
    expect(document.dataSources).toEqual([
      {
        key: 'items',
        label: 'items',
        schema: [{ name: 'details', type: 'object' }],
        type: 'array',
      },
      { key: 'code', label: 'code', sampleData: null, type: 'string' },
    ])
    expect(buildSampleInput(document)).toEqual({
      code: null,
      items: [{ details: {} }],
    })
  })

  it('normalizes explicit points', () => {
    const result = deserializeDocument({
      pages: [
        {
          elements: [
            {
              points: [null, { x: 2, y: 3 }, { x: Infinity, y: 9 }],
              type: 'line',
            },
          ],
        },
      ],
    })
    const [explicit] = result.document.pages[0].elements

    expect(explicit.points).toEqual([
      { x: 2, y: 3 },
      { x: 0, y: 9 },
    ])
    expect(explicit).toMatchObject({ height: 6, width: 2, x: 0, y: 3 })
  })

  it('keeps an unbound repeat group as a document group on load', () => {
    const { document } = deserializeDocument({
      pages: [{ elements: [{ id: 'text', type: 'text' }], id: 'page' }],
      repeatGroups: [
        { collection: '', elementIds: ['text'], id: 'group', pageId: 'page' },
      ],
    })
    expect(document.repeatGroups).toEqual([
      expect.objectContaining({
        collection: '',
        elementIds: ['text'],
        id: 'group',
      }),
    ])
  })

  it('discards repeat groups with missing pages or members', () => {
    const result = deserializeDocument({
      pages: [{ elements: [{ id: 'text', type: 'text' }], id: 'page' }],
      repeatGroups: [
        { collection: 'items', elementIds: ['text'], pageId: 'missing' },
        { collection: 'items', elementIds: ['missing'], pageId: 'page' },
        {
          collection: 'items',
          elementIds: ['text', 'missing'],
          id: 'group',
          pageId: 'page',
        },
      ],
    })

    expect(result.document.repeatGroups).toEqual([
      expect.objectContaining({ elementIds: ['text'], id: 'group' }),
    ])
  })
})
