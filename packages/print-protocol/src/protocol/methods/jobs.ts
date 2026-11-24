import { record, text } from '../decode.js'
import { decodeJob, parsePrintRequest } from '../print.js'
import { defineProcedure } from '../procedure.js'

export const getJob = defineProcedure(
  'jobs.get',
  'authenticated',
  (value) => {
    return { id: text(record(value).id, 1, 128) }
  },
  decodeJob,
)

export const submitJob = defineProcedure(
  'jobs.submit',
  'authenticated',
  (value) => {
    return { request: parsePrintRequest(record(value).request) }
  },
  decodeJob,
)
