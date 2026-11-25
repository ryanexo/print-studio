import type { JobStatus } from '../print.js'

import { array, empty, integer, invalid, record, text } from '../decode.js'
import { decodeJob, jobStatuses, parsePrintPayload } from '../print.js'
import { defineProcedure } from '../procedure.js'

/** 任务查询参数；省略字段时返回当前信任的全部任务快照。 */
export interface ListJobsParams {
  /** 最多返回的快照数量，按创建时间倒序。 */
  limit?: number
  /** 只返回该阶段的任务。 */
  status?: JobStatus
}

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

export const cancelJob = defineProcedure(
  'jobs.cancel',
  'authenticated',
  (value) => {
    return { id: text(record(value).id, 1, 128) }
  },
  decodeJob,
)

export const listJobs = defineProcedure(
  'jobs.list',
  'authenticated',
  (value) => {
    const params = record(value)
    return {
      limit:
        params.limit === undefined ? undefined : integer(params.limit, 1, 1000),
      status:
        params.status === undefined
          ? undefined
          : (jobStatuses.find((item) => item === params.status) ?? invalid()),
    }
  },
  (value) => array(value, decodeJob),
)

export const watchJobs = defineProcedure(
  'jobs.watch',
  'authenticated',
  empty,
  empty,
)

export const unwatchJobs = defineProcedure(
  'jobs.unwatch',
  'authenticated',
  empty,
  empty,
)
