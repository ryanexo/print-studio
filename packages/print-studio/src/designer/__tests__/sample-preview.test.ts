import { describe, expect, it, vi } from 'vitest'

import { registerBuiltinElements } from '../../elements'
import {
  createSamplePreview,
  SAMPLE_PREVIEW_FORMAT_LIMIT,
  SAMPLE_PREVIEW_TEXT_LIMIT,
} from '../services/sample-preview'

registerBuiltinElements()

describe('sample preview', () => {
  it.each([
    [undefined, 'missing', ''],
    [null, 'null', ''],
    ['', 'emptyString', ''],
    [false, 'text', 'false'],
    [0, 'text', '0'],
    ['hello', 'text', 'hello'],
    [Symbol('value'), 'unsupported', ''],
    [1n, 'unsupported', ''],
  ])('summarizes %s without conflating empty values', (value, kind, text) => {
    expect(createSamplePreview(value)).toMatchObject({ kind, text })
  })

  it('never traverses objects or coerces them for formatting', () => {
    const format = vi.fn()
    const object = {
      get nested(): never {
        throw new Error('Must not read children')
      },
      toJSON(): never {
        throw new Error('Must not serialize')
      },
      toString(): never {
        throw new Error('Must not coerce')
      },
    }
    expect(
      createSamplePreview(object, { expectedType: 'string', format }),
    ).toMatchObject({
      formattingSkipped: true,
      kind: 'object',
      typeMismatch: true,
    })
    expect(format).not.toHaveBeenCalled()
  })

  it('handles cyclic and deeply nested objects without recursion', () => {
    const cyclic: Record<string, unknown> = {}
    cyclic.self = cyclic
    let deep: unknown = {}
    for (let depth = 0; depth < 20_000; depth += 1) {
      deep = { nested: deep }
    }
    expect(createSamplePreview(cyclic).kind).toBe('object')
    expect(createSamplePreview(deep).kind).toBe('object')
  })

  it('only reads array length, even for huge or cyclic collections', () => {
    const collection: unknown[] = []
    collection.length = 10_000_000
    Object.defineProperty(collection, 0, {
      get(): never {
        throw new Error('Must not read items')
      },
    })
    expect(
      createSamplePreview(collection, { expectedType: 'array' }),
    ).toMatchObject({ count: 10_000_000, kind: 'array', typeMismatch: false })
    const cyclic: unknown[] = []
    cyclic.push(cyclic)
    expect(createSamplePreview(cyclic)).toMatchObject({
      count: 1,
      kind: 'array',
    })
    expect(createSamplePreview([])).toMatchObject({ count: 0, kind: 'array' })
  })

  it('skips formatting million-character inputs and only retains a bounded prefix', () => {
    const format = vi.fn()
    const preview = createSamplePreview('a'.repeat(1_000_000), { format })
    expect(format).not.toHaveBeenCalled()
    expect(preview).toMatchObject({
      formattingSkipped: true,
      length: 1_000_000,
      text: `${'a'.repeat(SAMPLE_PREVIEW_TEXT_LIMIT)}\u2026`,
    })
  })

  it('formats the complete bounded input, then limits the output', () => {
    const input = 'a'.repeat(SAMPLE_PREVIEW_FORMAT_LIMIT)
    const format = vi.fn(() => input.toUpperCase())
    const preview = createSamplePreview(input, { format })
    expect(format).toHaveBeenCalledWith(input)
    expect(preview).toMatchObject({
      formattingSkipped: false,
      length: input.length,
      text: `${'A'.repeat(SAMPLE_PREVIEW_TEXT_LIMIT)}\u2026`,
    })
    createSamplePreview(`${input}a`, { format })
    expect(format).toHaveBeenCalledTimes(1)
  })

  it('does not truncate short strings or split surrogate pairs', () => {
    expect(
      createSamplePreview('a'.repeat(SAMPLE_PREVIEW_TEXT_LIMIT)).length,
    ).toBeUndefined()
    const preview = createSamplePreview(
      `${'a'.repeat(SAMPLE_PREVIEW_TEXT_LIMIT - 1)}\u{1f600}tail`,
    )
    expect(preview.text).toBe(
      `${'a'.repeat(SAMPLE_PREVIEW_TEXT_LIMIT - 1)}\u2026`,
    )
  })

  it('accepts date strings and timestamps, but skips mismatched types', () => {
    expect(
      createSamplePreview('2026-11-07', { expectedType: 'date' }).typeMismatch,
    ).toBe(false)
    expect(createSamplePreview(0, { expectedType: 'date' }).typeMismatch).toBe(
      false,
    )
    const format = vi.fn()
    expect(
      createSamplePreview([], { expectedType: 'number', format }),
    ).toMatchObject({ kind: 'array', typeMismatch: true })
    expect(
      createSamplePreview('123', { expectedType: 'number', format }),
    ).toMatchObject({
      formattingSkipped: true,
      text: '123',
      typeMismatch: true,
    })
    expect(format).not.toHaveBeenCalled()
  })
})
