import { describe, expect, it } from 'vitest'

import {
  cancelRequestFrame,
  classifyFrame,
  parseControl,
  parseEvent,
  parseRequest,
  parseResponse,
  pingFrame,
  pongFrame,
  readCorrelationId,
} from '../src/protocol/envelope'
import { ProtocolError } from '../src/protocol/errors'

describe('request envelope boundaries', () => {
  it('accepts boundary lengths and arbitrary params values', () => {
    expect(
      parseRequest({
        id: 'x'.repeat(128),
        method: 'm'.repeat(128),
        params: null,
      }),
    ).toEqual({ id: 'x'.repeat(128), method: 'm'.repeat(128), params: null })
    expect(
      parseRequest({ id: 'x', method: 'm', params: [1, { deep: true }] }),
    ).toEqual({
      id: 'x',
      method: 'm',
      params: [1, { deep: true }],
    })
  })

  it.each([
    [
      'id over 128 characters',
      { id: 'x'.repeat(129), method: 'm', params: null },
    ],
    ['empty id', { id: '', method: 'm', params: null }],
    ['non-string id', { id: 1, method: 'm', params: null }],
    ['missing id', { method: 'm', params: null }],
    ['empty method', { id: 'x', method: '', params: null }],
    [
      'method over 128 characters',
      { id: 'x', method: 'm'.repeat(129), params: null },
    ],
    ['non-string method', { id: 'x', method: 1, params: null }],
    ['missing params key', { id: 'x', method: 'm' }],
    ['null frame', null],
    ['array frame', ['request']],
    ['string frame', 'request'],
    ['number frame', 1],
  ])('rejects %s', (_label, frame) => {
    expect(() => parseRequest(frame)).toThrow(ProtocolError)
  })

  it.each([
    ['id at 128 characters', 'x'.repeat(128), 'x'.repeat(128)],
    ['id at 129 characters', 'x'.repeat(129), undefined],
    ['missing id', undefined, undefined],
    ['empty id', '', undefined],
  ])('extracts readCorrelationId for %s', (_label, id, expected) => {
    expect(readCorrelationId({ id })).toEqual(expected)
  })

  it('returns undefined readCorrelationId for invalid carriers', () => {
    expect(readCorrelationId(null)).toBeUndefined()
    expect(readCorrelationId([])).toBeUndefined()
    expect(readCorrelationId({ id: 1 })).toBeUndefined()
    expect(readCorrelationId({})).toBeUndefined()
  })
})

describe('response envelope boundaries', () => {
  it('accepts both branches with optional retry fields', () => {
    expect(parseResponse({ id: 'r', ok: true, result: 7 })).toEqual({
      id: 'r',
      ok: true,
      result: 7,
    })
    expect(
      parseResponse({
        error: { code: 'X', message: 'm', retryable: false, retryAfterMs: 0 },
        id: 'r',
        ok: false,
      }),
    ).toEqual({
      error: { code: 'X', message: 'm', retryable: false, retryAfterMs: 0 },
      id: 'r',
      ok: false,
    })
  })

  it.each([
    [
      'success carrying an error',
      { error: { code: 'X', message: 'm' }, id: 'r', ok: true, result: 1 },
    ],
    ['success without a result', { id: 'r', ok: true }],
    [
      'failure carrying a result',
      { error: { code: 'X', message: 'm' }, id: 'r', ok: false, result: 1 },
    ],
    [
      'empty error code',
      { error: { code: '', message: 'm' }, id: 'r', ok: false },
    ],
    ['missing error message', { error: { code: 'X' }, id: 'r', ok: false }],
    ['non-record error', { error: 'boom', id: 'r', ok: false }],
    [
      'non-boolean retryable',
      {
        error: { code: 'X', message: 'm', retryable: 'yes' },
        id: 'r',
        ok: false,
      },
    ],
    [
      'null retryable',
      {
        error: { code: 'X', message: 'm', retryable: null },
        id: 'r',
        ok: false,
      },
    ],
    [
      'non-number retryAfterMs',
      {
        error: { code: 'X', message: 'm', retryAfterMs: 'soon' },
        id: 'r',
        ok: false,
      },
    ],
    ['invalid id', { error: { code: 'X', message: 'm' }, id: '', ok: false }],
    ['missing ok flag', { id: 'r', result: 1 }],
    ['non-record frame', null],
    ['array frame', ['response']],
  ])('rejects %s', (_label, frame) => {
    expect(() => parseResponse(frame)).toThrow(ProtocolError)
  })
})

describe('event envelope boundaries', () => {
  it('accepts event names up to 128 characters', () => {
    expect(parseEvent({ event: 'e'.repeat(128), params: null })).toEqual({
      event: 'e'.repeat(128),
      params: null,
    })
  })

  it.each([
    ['event over 128 characters', { event: 'e'.repeat(129), params: null }],
    ['empty event name', { event: '', params: null }],
    ['missing params key', { event: 'e' }],
    ['non-string event', { event: 1, params: null }],
    ['non-record frame', null],
    ['array frame', ['event']],
  ])('rejects %s', (_label, frame) => {
    expect(() => parseEvent(frame)).toThrow(ProtocolError)
  })
})

describe('control envelope boundaries', () => {
  it('accepts ping and pong with optional timestamps', () => {
    expect(parseControl({ ctl: 'ping', t: 7 })).toEqual({ ctl: 'ping', t: 7 })
    expect(parseControl({ ctl: 'ping' })).toEqual({ ctl: 'ping' })
    expect(parseControl({ ctl: 'ping', t: 'soon' })).toEqual({ ctl: 'ping' })
    expect(parseControl({ ctl: 'ping', id: 'ignored' })).toEqual({
      ctl: 'ping',
    })
    expect(parseControl({ ctl: 'pong', t: 0 })).toEqual({ ctl: 'pong', t: 0 })
  })

  it('accepts cancel-req with ids at the boundary', () => {
    expect(parseControl({ ctl: 'cancel-req', id: 'a'.repeat(128) })).toEqual({
      ctl: 'cancel-req',
      id: 'a'.repeat(128),
    })
  })

  it.each([
    ['cancel-req without id', { ctl: 'cancel-req' }],
    ['cancel-req with overlong id', { ctl: 'cancel-req', id: 'x'.repeat(129) }],
    ['cancel-req with non-string id', { ctl: 'cancel-req', id: 1 }],
    ['unknown operation', { ctl: 'unknown' }],
    ['non-string operation', { ctl: 1 }],
    ['missing operation', { id: 'x' }],
    ['non-record frame', null],
    ['array frame', ['control']],
  ])('rejects %s', (_label, frame) => {
    expect(() => parseControl(frame)).toThrow(ProtocolError)
  })

  it('builds outbound control frames', () => {
    expect(pongFrame(3)).toEqual({ ctl: 'pong', t: 3 })
    expect(pongFrame()).toEqual({ ctl: 'pong' })
    expect(pingFrame()).toEqual({ ctl: 'ping' })
    expect(pingFrame(9)).toEqual({ ctl: 'ping', t: 9 })
    expect(cancelRequestFrame('c-1')).toEqual({ ctl: 'cancel-req', id: 'c-1' })
  })
})

describe('message classification precedence', () => {
  it('classifies control frames before responses', () => {
    expect(
      classifyFrame({ ctl: 'ping', id: 'x', ok: true, result: 1 }),
    ).toEqual({
      frame: { ctl: 'ping' },
      kind: 'control',
    })
  })

  it('classifies responses before requests', () => {
    expect(
      classifyFrame({
        error: { code: 'E', message: 'm' },
        id: 'x',
        method: 'm',
        ok: false,
        params: {},
      }),
    ).toMatchObject({
      frame: { error: { code: 'E' }, id: 'x', ok: false },
      kind: 'response',
    })
  })

  it('classifies requests before events', () => {
    expect(
      classifyFrame({ event: 'e', id: 'x', method: 'm', params: {} }),
    ).toEqual({ frame: { id: 'x', method: 'm', params: {} }, kind: 'request' })
  })

  it('does not fall through when the higher-priority branch fails', () => {
    // 非法 ctl 遮蔽合法响应
    expect(
      classifyFrame({ ctl: 'bogus', id: 'x', ok: true, result: 1 }),
    ).toEqual({
      kind: 'unknown',
    })
    // 缺少 result 的响应遮蔽合法请求
    expect(
      classifyFrame({ id: 'x', method: 'm', ok: true, params: {} }),
    ).toEqual({
      kind: 'unknown',
    })
    // 缺少 id 的取消帧遮蔽合法事件
    expect(
      classifyFrame({ ctl: 'cancel-req', event: 'e', params: {} }),
    ).toEqual({
      kind: 'unknown',
    })
    // 空 method 遮蔽合法事件
    expect(
      classifyFrame({ event: 'e', id: 'x', method: '', params: {} }),
    ).toEqual({
      kind: 'unknown',
    })
    // 缺少 error 体的失败响应遮蔽合法事件
    expect(
      classifyFrame({
        error: {},
        event: 'e',
        id: 'x',
        ok: false,
        params: {},
      }),
    ).toEqual({
      kind: 'unknown',
    })
  })

  it('classifies well-formed frames of each kind', () => {
    expect(classifyFrame({ id: 'x', method: 'm', params: 1 })).toEqual({
      frame: { id: 'x', method: 'm', params: 1 },
      kind: 'request',
    })
    expect(classifyFrame({ event: 'e', params: 1 })).toEqual({
      frame: { event: 'e', params: 1 },
      kind: 'event',
    })
    expect(classifyFrame({ ctl: 'cancel-req', id: 'x' })).toEqual({
      frame: { ctl: 'cancel-req', id: 'x' },
      kind: 'control',
    })
    expect(
      classifyFrame({ id: 'x'.repeat(128), method: 'm', params: null }).kind,
    ).toBe('request')
  })

  it.each([
    ['null', null],
    ['undefined', undefined],
    ['number', 0],
    ['string', 'frame'],
    ['boolean', true],
    ['array', []],
    ['empty object', {}],
    ['lone id', { id: 'x' }],
    ['request without params', { id: 'x', method: 'm' }],
    ['event without params', { event: 'e' }],
    ['request id over limit', { id: 'x'.repeat(129), method: 'm', params: {} }],
    ['cancel-req without id', { ctl: 'cancel-req' }],
  ])('treats %s as unknown', (_label, frame) => {
    expect(classifyFrame(frame)).toEqual({ kind: 'unknown' })
  })
})
