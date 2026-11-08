import { beforeEach, describe, expect, it } from 'vitest'

import type { Point } from '@/core/geometry'

import { elementRegistry, registerBuiltinElements } from '@/elements'
import { rectElement } from '@/elements/definitions/rect-element'

import { transformFieldsFor } from '../components/panels/transform-fields'

beforeEach(() => {
  registerBuiltinElements()
})

describe('transform field terminology', () => {
  it('uses the same rotation field for every builtin element', () => {
    const rotationField = transformFieldsFor(undefined).find(
      (field) => field.key === 'rotation',
    )

    expect(rotationField).toMatchObject({
      key: 'rotation',
      label: '旋转',
      step: 1,
      type: 'number',
      unit: '°',
    })

    for (const definition of elementRegistry.list()) {
      const fields = transformFieldsFor(definition)

      expect(fields.find((field) => field.key === 'rotation')).toBe(
        rotationField,
      )
      expect(fields.some((field) => field.label === '角度')).toBe(false)
    }
  })

  it('keeps length specific to the point-based capability, not the element type', () => {
    const definition = {
      ...rectElement,
      pointBased: {
        createPoints: (start: Point, end: Point) => [start, end],
      },
      type: 'custom-point-element',
    }

    expect(transformFieldsFor(definition).map((field) => field.label)).toEqual([
      'X',
      'Y',
      '长度',
      '旋转',
      '不透明度',
      '每页显示',
    ])
    expect(transformFieldsFor(rectElement).map((field) => field.label)).toEqual(
      ['X', 'Y', '宽', '高', '旋转', '不透明度', '每页显示'],
    )
  })
})
