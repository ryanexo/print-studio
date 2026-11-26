import { describe, expect, it } from 'vitest'

import {
  paperNames,
  parsePrintSettings,
  selectPrintPages,
} from '../src/index.js'

describe('print settings', () => {
  it('normalizes ranges and preserves mutually exclusive print modes and scaling', () => {
    expect(
      parsePrintSettings({
        duplex: 'short-edge',
        grayscale: true,
        mode: 'silent',
        orientation: 'landscape',
        pageParity: 'odd',
        pageRanges: [
          { from: 4, to: 9 },
          { from: 1, to: 4 },
        ],
        paperName: 'A5',
        scaling: { mode: 'custom', percent: 125 },
      }),
    ).toEqual({
      duplex: 'short-edge',
      grayscale: true,
      mode: 'silent',
      orientation: 'landscape',
      pageParity: 'odd',
      pageRanges: [{ from: 1, to: 9 }],
      paperName: 'A5',
      scaling: { mode: 'custom', percent: 125 },
    })
  })

  it.each([
    { mode: 'both' },
    { scaleFactor: 125 },
    { grayscale: 'true' },
    { orientation: 'vertical' },
    { pageParity: 'first' },
    { pageRanges: [] },
    { pageRanges: [{ from: 0, to: 1 }] },
    { pageRanges: [{ from: 4, to: 3 }] },
    { scaling: { mode: 'custom' } },
    { scaling: { mode: 'custom', percent: 201 } },
    { scaling: { mode: 'actual', percent: 100 } },
  ])('rejects invalid print settings %j', (options) => {
    expect(() => parsePrintSettings(options)).toThrow(
      expect.objectContaining({ code: 'INVALID_PARAMS' }),
    )
  })

  it('rejects sparse page ranges during decoding and selection', () => {
    const options = { pageRanges: [{ from: 1, to: 1 }] }
    options.pageRanges.length = 2
    const error = expect.objectContaining({ code: 'INVALID_PARAMS' })
    expect(() => parsePrintSettings(options)).toThrow(error)
    expect(() => selectPrintPages(3, options)).toThrow(error)
  })

  it('does not let callers add paper names to the decoder', () => {
    expect(Reflect.set(paperNames, paperNames.length, 'not-a-paper')).toBe(
      false,
    )
    expect(() => parsePrintSettings({ paperName: 'not-a-paper' })).toThrow(
      expect.objectContaining({ code: 'INVALID_PARAMS' }),
    )
  })

  it('rejects an unknown page parity supplied by a JavaScript caller', () => {
    expect(() =>
      Reflect.apply(selectPrintPages, undefined, [4, { pageParity: 'typo' }]),
    ).toThrow(expect.objectContaining({ code: 'INVALID_PARAMS' }))
  })

  it('selects actual pages in original order without duplicates', () => {
    expect(selectPrintPages(5)).toEqual([1, 2, 3, 4, 5])
    expect(
      selectPrintPages(9, {
        pageParity: 'even',
        pageRanges: [
          { from: 3, to: 8 },
          { from: 1, to: 4 },
        ],
      }),
    ).toEqual([2, 4, 6, 8])
    expect(selectPrintPages(9, { pageRanges: [{ from: 3, to: 3 }] })).toEqual([
      3,
    ])
    expect(() =>
      selectPrintPages(3, {
        pageParity: 'even',
        pageRanges: [{ from: 1, to: 1 }],
      }),
    ).toThrow()
    expect(() =>
      selectPrintPages(3, { pageRanges: [{ from: 1, to: 4 }] }),
    ).toThrow()
  })
})
