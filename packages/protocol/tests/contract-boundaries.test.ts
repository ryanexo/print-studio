import { describe, expect, it } from 'vitest'

import type { ExtensionContract } from '../src/protocol/contract'

import { createPrintContract, printSubmitContract } from '../src/print/contract'
import {
  identityDecoder,
  jsonPayload,
  validateExtensionContract,
} from '../src/protocol/contract'
import {
  base64ByteLength,
  integer,
  isRecord,
  oneOf,
  optionalInteger,
  optionalOneOf,
  optionalString,
  record,
  stringOf,
  validateParam,
} from '../src/protocol/decode'
import { ProtocolError } from '../src/protocol/errors'
import {
  decodeHandshakeLimits,
  DEFAULT_SERVER_LIMITS,
} from '../src/protocol/limits'
import {
  PROTOCOL_VERSION,
  SUPPORTED_PROTOCOL_VERSIONS,
} from '../src/protocol/version'

const methodDef = () =>
  ({
    access: 'negotiated',
    params: jsonPayload(identityDecoder),
    result: jsonPayload(identityDecoder),
  }) as const
const eventDef = () =>
  ({ access: 'negotiated', params: jsonPayload(identityDecoder) }) as const

const makeExt = (
  id: string,
  methodCount = 1,
  eventCount = 0,
): ExtensionContract => ({
  events: Object.fromEntries(
    Array.from({ length: eventCount }, (_, i) => [`${id}.e${i}`, eventDef()]),
  ),
  id,
  methods: Object.fromEntries(
    Array.from({ length: methodCount }, (_, i) => [`${id}.m${i}`, methodDef()]),
  ),
  version: 1,
})

const asContract = (value: unknown): ExtensionContract =>
  value as ExtensionContract

describe('extension contract validation', () => {
  it('accepts valid contracts at boundary sizes', () => {
    expect(() =>
      validateExtensionContract({
        events: {},
        id: 'a',
        methods: {},
        version: 1,
      }),
    ).not.toThrow()
    expect(() =>
      validateExtensionContract({
        events: {},
        id: 'a'.repeat(64),
        methods: {},
        version: 1,
      }),
    ).not.toThrow()
    expect(() =>
      validateExtensionContract({
        events: {},
        id: 'demo',
        methods: {},
        version: 9007199254740991,
      }),
    ).not.toThrow()
    expect(() =>
      validateExtensionContract(makeExt('demo', 256, 0)),
    ).not.toThrow()
    expect(() =>
      validateExtensionContract(makeExt('demo', 0, 256)),
    ).not.toThrow()
  })

  it.each([
    ['uppercase id', 'Demo'],
    ['leading digit', '1demo'],
    ['leading hyphen', '-demo'],
    ['id over 64 characters', 'a'.repeat(65)],
    ['reserved handshake namespace', 'handshake'],
    ['reserved protocol namespace', 'protocol'],
    ['reserved session namespace', 'session'],
  ])('rejects %s', (_label, id) => {
    expect(() =>
      validateExtensionContract({
        events: {},
        id: id as string,
        methods: {},
        version: 1,
      }),
    ).toThrow(RangeError)
  })

  it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    'rejects version %j',
    (version) => {
      expect(() =>
        validateExtensionContract({
          events: {},
          id: 'demo',
          methods: {},
          version,
        }),
      ).toThrow(RangeError)
    },
  )

  it('rejects malformed member collections', () => {
    expect(() =>
      validateExtensionContract(
        asContract({ events: null, id: 'demo', methods: {}, version: 1 }),
      ),
    ).toThrow(RangeError)
    expect(() =>
      validateExtensionContract(
        asContract({ events: [], id: 'demo', methods: {}, version: 1 }),
      ),
    ).toThrow(RangeError)
    expect(() =>
      validateExtensionContract(
        asContract({ events: {}, id: 'demo', methods: null, version: 1 }),
      ),
    ).toThrow(RangeError)
  })

  it('rejects member counts over 256', () => {
    expect(() => validateExtensionContract(makeExt('demo', 257, 0))).toThrow(
      'Extension is too large',
    )
    expect(() => validateExtensionContract(makeExt('demo', 0, 257))).toThrow(
      'Extension is too large',
    )
  })

  it.each([
    ['name without the namespace prefix', 'echo'],
    ['name with a foreign prefix', 'other.echo'],
    ['name with uppercase characters', 'demo.Echo'],
    ['name with underscores', 'demo.echo_x'],
    ['name over 128 characters', `demo.${'a'.repeat(124)}`],
  ])('rejects method names with %s', (_label, name) => {
    expect(() =>
      validateExtensionContract({
        events: {},
        id: 'demo',
        methods: { [name as string]: methodDef() },
        version: 1,
      }),
    ).toThrow(RangeError)
  })

  it('accepts method names at the length boundary', () => {
    expect(() =>
      validateExtensionContract({
        events: {},
        id: 'demo',
        methods: { [`demo.${'a'.repeat(123)}`]: methodDef() },
        version: 1,
      }),
    ).not.toThrow()
  })

  it.each([
    ['null method contract', { 'demo.echo': null }],
    [
      'unknown access level',
      {
        'demo.echo': {
          access: 'guest',
          params: jsonPayload(identityDecoder),
          result: jsonPayload(identityDecoder),
        },
      },
    ],
    [
      'non-function params decoder',
      {
        'demo.echo': {
          access: 'negotiated',
          params: 'x',
          result: jsonPayload(identityDecoder),
        },
      },
    ],
    [
      'missing result decoder',
      {
        'demo.echo': {
          access: 'negotiated',
          params: jsonPayload(identityDecoder),
          result: undefined,
        },
      },
    ],
  ])('rejects method contracts with %s', (_label, methods) => {
    expect(() =>
      validateExtensionContract(
        asContract({ events: {}, id: 'demo', methods, version: 1 }),
      ),
    ).toThrow(RangeError)
  })

  it.each([
    [
      'unknown access level',
      {
        'demo.changed': {
          access: 'guest',
          params: jsonPayload(identityDecoder),
        },
      },
    ],
    [
      'non-function params decoder',
      { 'demo.changed': { access: 'negotiated', params: 1 } },
    ],
    ['missing params decoder', { 'demo.changed': { access: 'negotiated' } }],
  ])('rejects event contracts with %s', (_label, events) => {
    expect(() =>
      validateExtensionContract(
        asContract({ events, id: 'demo', methods: {}, version: 1 }),
      ),
    ).toThrow(RangeError)
  })

  it('rejects event names outside the namespace or over the limit', () => {
    expect(() =>
      validateExtensionContract({
        events: { 'other.changed': eventDef() },
        id: 'demo',
        methods: {},
        version: 1,
      }),
    ).toThrow(RangeError)
    expect(() =>
      validateExtensionContract({
        events: { [`demo.${'a'.repeat(124)}`]: eventDef() },
        id: 'demo',
        methods: {},
        version: 1,
      }),
    ).toThrow(RangeError)
  })
})

describe('decode primitives', () => {
  it('bounds integers', () => {
    expect(integer(1, 1, 10)).toBe(1)
    expect(integer(10, 1, 10)).toBe(10)
    expect(integer(-5, -10)).toBe(-5)
    expect(() => integer(0, 1)).toThrow(RangeError)
    expect(() => integer(11, 1, 10)).toThrow(RangeError)
    expect(() => integer(1.5, 1)).toThrow(RangeError)
    expect(() => integer(Number.NaN, 1)).toThrow(RangeError)
    expect(() => integer(Number.POSITIVE_INFINITY, 1)).toThrow(RangeError)
    expect(() => integer('5', 1)).toThrow(RangeError)
    expect(optionalInteger(undefined, 1)).toBeUndefined()
    expect(optionalInteger(4, 1, 4)).toBe(4)
    expect(() => optionalInteger(5, 1, 4)).toThrow(RangeError)
  })

  it('bounds strings and enum values', () => {
    expect(stringOf('abc', 1, 5)).toBe('abc')
    expect(stringOf('', 0, 0)).toBe('')
    expect(() => stringOf('', 1, 5)).toThrow(RangeError)
    expect(() => stringOf('abcdef', 1, 5)).toThrow(RangeError)
    expect(() => stringOf(5, 0, 5)).toThrow(RangeError)
    expect(optionalString(undefined, 1, 5)).toBeUndefined()
    expect(() => optionalString('ab', 3, 5)).toThrow(RangeError)
    expect(oneOf('a', ['a', 'b'])).toBe('a')
    expect(() => oneOf('c', ['a', 'b'])).toThrow(RangeError)
    expect(() => oneOf(1, ['a', 'b'])).toThrow(RangeError)
    expect(optionalOneOf(undefined, ['a', 'b'], 'b')).toBe('b')
    expect(optionalOneOf('a', ['a', 'b'], 'b')).toBe('a')
    expect(() => optionalOneOf('x', ['a', 'b'], 'b')).toThrow(RangeError)
  })

  it('accepts only plain objects', () => {
    expect(record({ a: 1 })).toEqual({ a: 1 })
    expect(() => record(null)).toThrow(RangeError)
    expect(() => record([1])).toThrow(RangeError)
    expect(() => record('x')).toThrow(RangeError)
    expect(() => record(undefined)).toThrow(RangeError)
    expect(isRecord([])).toBe(false)
    expect(isRecord({ length: 0 })).toBe(true)
  })

  it('converts validator failures into protocol parameter errors', () => {
    expect(validateParam(() => 7)).toBe(7)
    const protocolFailure = new ProtocolError('CUSTOM', 'custom failure')
    let caught: unknown
    try {
      validateParam(() => {
        throw protocolFailure
      })
    } catch (error) {
      caught = error
    }
    expect(caught).toBe(protocolFailure)
    caught = undefined
    try {
      validateParam(() => {
        throw new RangeError('bad param')
      })
    } catch (error) {
      caught = error
    }
    expect(caught).toMatchObject({
      code: 'INVALID_PARAMS',
      message: 'bad param',
    })
    caught = undefined
    try {
      validateParam(() => {
        throw 'boom'
      })
    } catch (error) {
      caught = error
    }
    expect(caught).toMatchObject({
      code: 'INVALID_PARAMS',
      message: 'Invalid parameters',
    })
  })

  it.each([
    ['empty string', '', 0],
    ['single padded pair', 'QQ==', 1],
    ['one padding character', 'AAA=', 2],
    ['unpadded triple', 'QUJD', 3],
    ['double padding', 'QUJDRA==', 4],
    ['missing padding', 'QQ', Number.NaN],
    ['single character', 'A', Number.NaN],
    ['padding only', '====', Number.NaN],
    ['padding mid-string', 'A=AA', Number.NaN],
    ['invalid characters', '!!!!', Number.NaN],
    ['non-ascii characters', '中中中中', Number.NaN],
  ])('measures the base64 byte length of %s', (_label, data, expected) => {
    expect(base64ByteLength(data as string)).toBe(expected)
  })
})

describe('wire limits', () => {
  it('decodes boundary values', () => {
    expect(
      decodeHandshakeLimits({
        maxInFlightRequests: 65536,
        maxMessageBytes: 2147483647,
      }),
    ).toEqual({ maxInFlightRequests: 65536, maxMessageBytes: 2147483647 })
    expect(
      decodeHandshakeLimits({ maxInFlightRequests: 1, maxMessageBytes: 1 }),
    ).toEqual({
      maxInFlightRequests: 1,
      maxMessageBytes: 1,
    })
  })

  it.each([
    ['missing envelope', null],
    ['array envelope', [1]],
    ['zero in-flight', { maxInFlightRequests: 0, maxMessageBytes: 1024 }],
    [
      'in-flight over the cap',
      { maxInFlightRequests: 65537, maxMessageBytes: 1024 },
    ],
    ['zero message bytes', { maxInFlightRequests: 1, maxMessageBytes: 0 }],
    [
      'message bytes over the cap',
      { maxInFlightRequests: 1, maxMessageBytes: 2147483648 },
    ],
    [
      'non-integer in-flight',
      { maxInFlightRequests: 1.5, maxMessageBytes: 1024 },
    ],
  ])('rejects %s', (_label, value) => {
    expect(() => decodeHandshakeLimits(value)).toThrow(RangeError)
  })

  it('freezes the default service limits', () => {
    expect(Object.isFrozen(DEFAULT_SERVER_LIMITS)).toBe(true)
    expect(DEFAULT_SERVER_LIMITS).toEqual({
      maxConnections: 100,
      maxGlobalInFlightRequests: 256,
      maxInFlightRequests: 32,
      maxMessageBytes: 5 * 1024 * 1024,
      maxMethodInFlightRequests: 16,
      maxSendBufferBytes: 10 * 1024 * 1024,
    })
  })
})

describe('protocol version constants', () => {
  it('pins the wire version', () => {
    expect(PROTOCOL_VERSION).toBe(3)
    expect(SUPPORTED_PROTOCOL_VERSIONS).toEqual([3])
    expect(Object.isFrozen(SUPPORTED_PROTOCOL_VERSIONS)).toBe(true)
  })
})

describe('print contract', () => {
  const submitParams =
    printSubmitContract.methods['print.jobs.submit'].params.decode

  it('passes its own contract validation and composes capability sets', () => {
    expect(() => validateExtensionContract(printSubmitContract)).not.toThrow()
    const full = createPrintContract({
      events: true,
      jobs: true,
      printers: true,
    })
    expect(() => validateExtensionContract(full)).not.toThrow()
    expect(Object.keys(full.methods).sort()).toEqual([
      'print.jobs.cancel',
      'print.jobs.get',
      'print.jobs.list',
      'print.jobs.submit',
      'print.printers.get',
      'print.printers.list',
    ])
    expect(Object.keys(full.events)).toEqual(['print.jobs.changed'])
    expect(Object.keys(createPrintContract().methods)).toEqual([
      'print.jobs.submit',
    ])
    expect(
      Object.keys(createPrintContract({ printers: true }).methods).sort(),
    ).toEqual([
      'print.jobs.submit',
      'print.printers.get',
      'print.printers.list',
    ])
    expect(
      Object.keys(createPrintContract({ jobs: true }).methods).sort(),
    ).toEqual([
      'print.jobs.cancel',
      'print.jobs.get',
      'print.jobs.list',
      'print.jobs.submit',
    ])
    expect(Object.keys(createPrintContract({ events: true }).events)).toEqual([
      'print.jobs.changed',
    ])
  })

  it.each([
    ['missing content', {}],
    ['non-object content', { content: 'pdf' }],
    ['empty content type', { content: { data: 'AQID', type: '' } }],
    [
      'overlong content type',
      { content: { data: 'AQID', type: 't'.repeat(129) } },
    ],
    ['non-string content data', { content: { data: 42, type: 'pdf' } }],
    [
      'empty printer id',
      { content: { data: 'AQID', type: 'pdf' }, printerId: '' },
    ],
    [
      'overlong printer id',
      { content: { data: 'AQID', type: 'pdf' }, printerId: 'p'.repeat(129) },
    ],
    [
      'non-string printer id',
      { content: { data: 'AQID', type: 'pdf' }, printerId: 7 },
    ],
    [
      'non-string idempotency key',
      { content: { data: 'AQID', type: 'pdf' }, idempotencyKey: 7 },
    ],
    ['array options', { content: { data: 'AQID', type: 'pdf' }, options: [] }],
    ['null options', { content: { data: 'AQID', type: 'pdf' }, options: null }],
  ])('rejects submit params with %s', (_label, params) => {
    expect(() => submitParams(params)).toThrow(RangeError)
  })

  it('accepts submit params at boundary lengths', () => {
    const minimal = { content: { data: '', type: 't'.repeat(128) } }
    expect(submitParams(minimal)).toEqual(minimal)
    const full = {
      content: { data: 'AQID', type: 'pdf' },
      idempotencyKey: 'k'.repeat(128),
      options: { copies: 2 },
      printerId: 'p'.repeat(128),
    }
    expect(submitParams(full)).toEqual(full)
  })

  it('validates ids, results and change payloads', () => {
    const full = createPrintContract({
      events: true,
      jobs: true,
      printers: true,
    })
    const requiredId = full.methods['print.jobs.get'].params.decode
    expect(() => requiredId({ id: '' })).toThrow(RangeError)
    expect(() => requiredId({ id: 'j'.repeat(129) })).toThrow(RangeError)
    expect(() => requiredId({ id: 5 })).toThrow(RangeError)
    expect(requiredId({ id: 'j'.repeat(128) })).toEqual({ id: 'j'.repeat(128) })

    const jobResult = full.methods['print.jobs.get'].result.decode
    expect(() => jobResult({ job: {} })).toThrow(RangeError)
    expect(() => jobResult({})).toThrow(RangeError)
    expect(jobResult({ extra: true, job: { id: 'j1' } })).toEqual({
      extra: true,
      job: { id: 'j1' },
    })

    const printersResult = full.methods['print.printers.list'].result.decode
    expect(() => printersResult({ printers: 'none' })).toThrow(RangeError)
    expect(() => printersResult({ printers: [{}] })).toThrow(RangeError)
    expect(printersResult({ printers: [] })).toEqual({ printers: [] })

    const changed = full.events['print.jobs.changed'].params.decode
    expect(() => changed({ jobId: '' })).toThrow(RangeError)
    expect(() => changed({ jobId: 'j'.repeat(129) })).toThrow(RangeError)
    expect(changed({ jobId: 'j1' })).toEqual({ jobId: 'j1' })
  })
})
