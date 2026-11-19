import { describe, expect, it } from 'vitest'

import type { DataSource } from '../types'

import {
  buildSampleInput,
  inferSourceSchema,
  sampleFromSource,
} from '../data-source'
import {
  findBindingField,
  findSourceCollection,
  findSourceField,
} from '../data-source-path'

const source: DataSource = {
  key: 'orders',
  label: 'Orders',
  schema: [
    { name: 'name', type: 'string' },
    {
      children: [{ name: 'amount', type: 'number' }],
      name: 'lines',
      type: 'array',
    },
  ],
  type: 'array',
}

describe('data source paths', () => {
  it('distinguishes explicit scalar roots from object fields with the same name', () => {
    const scalar: DataSource = {
      key: 'code',
      label: 'Code',
      type: 'string',
    }
    const object: DataSource = {
      key: 'code',
      label: 'Code',
      schema: [{ name: 'code', type: 'string' }],
      type: 'object',
    }
    expect(findSourceField(scalar, 'code')?.type).toBe('string')
    expect(findSourceField(object, 'code')).toMatchObject({ type: 'object' })
    expect(findSourceField(object, 'code.code')?.type).toBe('string')
    expect(
      buildSampleInput({
        dataSources: [scalar],
        name: 'test',
        pages: [],
        version: '1.0',
      }).code,
    ).toEqual(expect.any(String))
    expect(
      buildSampleInput({
        dataSources: [object],
        name: 'test',
        pages: [],
        version: '1.0',
      }).code,
    ).toEqual({ code: expect.any(String) })
  })

  it('infers root value shape and nested collection fields from samples', () => {
    const scalar = { ...inferSourceSchema(9), key: 'count', label: 'Count' }
    const sample = [{ quantity: 2 }]
    const array = { ...inferSourceSchema(sample), key: 'rows', label: 'Rows' }
    const object = {
      ...inferSourceSchema({ rows: sample }),
      key: 'order',
      label: 'Order',
    }

    expect(findSourceField(scalar, 'count')?.type).toBe('number')
    expect(findSourceField(scalar, 'count.value')).toBeUndefined()
    expect(sampleFromSource(scalar)).toEqual(expect.any(Number))
    expect(findSourceField(array, 'rows[0].quantity')?.type).toBe('number')
    expect(findSourceField(array, 'rows.items')).toBeUndefined()
    expect(sampleFromSource(array)).toEqual([{ quantity: expect.any(Number) }])
    expect(findSourceCollection(object, 'order')).toBeUndefined()
    expect(findSourceField(object, 'order.rows[0].quantity')?.type).toBe(
      'number',
    )
    expect(sampleFromSource(object)).toEqual({
      rows: [{ quantity: expect.any(Number) }],
    })
  })

  it('resolves array roots and arbitrary indexed nested arrays', () => {
    expect(findSourceCollection(source, 'orders')?.name).toBe('orders')
    expect(findSourceField(source, 'orders[12].lines[3].amount')?.type).toBe(
      'number',
    )
    expect(findSourceCollection(source, 'orders[12].lines')?.name).toBe('lines')
    expect(findSourceField(source, 'orders[12].lines.amount')).toBeUndefined()
    expect(
      findSourceField(source, 'orders[12].lines[3][4].amount'),
    ).toBeUndefined()
  })

  it('shares relative field resolution and rejects unrelated sources and missing paths', () => {
    expect(
      findBindingField([source], 'amount', 'orders[12].lines')?.field.type,
    ).toBe('number')
    expect(findSourceField(source, 'other[0].name')).toBeUndefined()
    expect(findSourceField(source, 'orders[0].missing')).toBeUndefined()
    expect(
      findBindingField([source], 'name', 'orders[0].missing'),
    ).toBeUndefined()
  })
})
