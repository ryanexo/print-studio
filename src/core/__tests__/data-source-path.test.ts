import { describe, expect, it } from 'vitest'

import type { DataSource } from '../types'

import {
  findBindingField,
  findSourceCollection,
  findSourceField,
} from '../data-source-path'

const source: DataSource = {
  key: 'orders',
  label: 'Orders',
  schema: [
    {
      children: [
        { name: 'name', type: 'string' },
        {
          children: [{ name: 'amount', type: 'number' }],
          name: 'lines',
          type: 'array',
        },
      ],
      name: 'items',
      type: 'array',
    },
  ],
}

describe('data source paths', () => {
  it('resolves transparent roots and arbitrary indexed nested arrays', () => {
    expect(findSourceCollection(source, 'orders')?.name).toBe('items')
    expect(findSourceField(source, 'orders[12].lines[3].amount')?.type).toBe(
      'number',
    )
    expect(findSourceCollection(source, 'orders[12].lines')?.name).toBe('lines')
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
