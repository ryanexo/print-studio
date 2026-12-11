import { describe, expect, it } from 'vitest'

import { parseGridClipboard } from '../components/fields/table-clipboard'

describe('table clipboard', () => {
  it('retains text, leading zeroes, trailing columns and quoted line breaks', () => {
    expect(
      parseGridClipboard('001\t"a\tb"\t\r\n"c\r\nd"\t"e""f"\t\r\n'),
    ).toEqual([
      ['001', 'a\tb', ''],
      ['c\nd', 'e"f', ''],
    ])
  })
})
