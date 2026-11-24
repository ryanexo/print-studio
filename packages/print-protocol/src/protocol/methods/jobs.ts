import { empty, invalid, record, text } from '../decode.js'
import { decodeJob, parsePrintPayload } from '../print.js'
import { defineProcedure } from '../procedure.js'

export const getJob = defineProcedure(
  'jobs.get',
  'authenticated',
  (value) => {
    return { id: text(record(value).id, 1, 128) }
  },
  decodeJob,
)

export const reserveJob = defineProcedure(
  'jobs.reserve',
  'authenticated',
  empty,
  (value) => {
    return { token: text(record(value).token, 1, 128) }
  },
)

export const submitJob = defineProcedure(
  'jobs.submit',
  'authenticated',
  (value) => {
    const params = record(value)
    if (Object.hasOwn(params, 'idempotencyKey')) {
      invalid()
    }
    return {
      request: parsePrintPayload(params.request),
      token: text(params.token, 1, 128),
    }
  },
  decodeJob,
)
