import type { PrintJob, PrintPayload } from '@/protocol/print.js'

import { ProtocolError } from '@/protocol/errors.js'

import type { PrintOperations } from './types.js'

const SUBMISSION_TTL_MS = 120_000
const MAX_SUBMISSIONS = 4096
const MAX_SUBMISSIONS_PER_TRUST = 1024

interface Submission {
  expiresAt: number
  result?: Promise<PrintJob>
  trustId: string
}

/**
 * 管理与信任记录绑定的短期提交令牌。同一令牌的提交共享首次操作的结果。
 *
 * @param submitJob - 执行首次提交的宿主操作。
 * @param generateToken - 返回密码学安全的随机令牌；格式错误或与现存令牌冲突时拒绝预留。
 * @returns 签发、提交和撤销令牌的注册表。
 * @example
 * const token = submissions.reserve(trustId)
 * const job = await submissions.submit(trustId, token, payload)
 */
export function createSubmissionRegistry(
  submitJob: PrintOperations['submitJob'],
  generateToken: () => string,
) {
  const submissions = new Map<string, Submission>()
  const trustCounts = new Map<string, number>()
  let nextExpiry = Infinity

  function remove(token: string, submission: Submission): void {
    submissions.delete(token)
    const remaining = (trustCounts.get(submission.trustId) ?? 1) - 1
    if (remaining > 0) {
      trustCounts.set(submission.trustId, remaining)
    } else {
      trustCounts.delete(submission.trustId)
    }
  }

  function reserve(trustId: string): string {
    const now = Date.now()
    if (now >= nextExpiry) {
      nextExpiry = Infinity
      for (const [token, submission] of submissions) {
        if (submission.expiresAt <= now) {
          remove(token, submission)
        } else {
          nextExpiry = Math.min(nextExpiry, submission.expiresAt)
        }
      }
    }
    if (
      submissions.size >= MAX_SUBMISSIONS ||
      (trustCounts.get(trustId) ?? 0) >= MAX_SUBMISSIONS_PER_TRUST
    ) {
      throw new ProtocolError(
        'SERVER_BUSY',
        'Too many active submission tokens',
      )
    }

    const token: unknown = generateToken()
    if (
      typeof token !== 'string' ||
      token.length < 1 ||
      token.length > 128 ||
      submissions.has(token)
    ) {
      throw new Error('Invalid or duplicate submission token from host')
    }
    const expiresAt = now + SUBMISSION_TTL_MS
    submissions.set(token, { expiresAt, trustId })
    trustCounts.set(trustId, (trustCounts.get(trustId) ?? 0) + 1)
    nextExpiry = Math.min(nextExpiry, expiresAt)
    return token
  }

  function submit(
    trustId: string,
    token: string,
    request: PrintPayload,
  ): Promise<PrintJob> {
    const submission = submissions.get(token)
    if (!submission || submission.trustId !== trustId) {
      throw new ProtocolError('SUBMISSION_TOKEN_INVALID')
    }
    if (submission.expiresAt <= Date.now()) {
      remove(token, submission)
      throw new ProtocolError('SUBMISSION_TOKEN_INVALID')
    }

    // 网页自带的去重键优先于提交令牌，同一键在宿主队列持久去重。
    submission.result ??= Promise.resolve().then(() =>
      submitJob(trustId, {
        ...request,
        idempotencyKey: request.idempotencyKey ?? token,
      }),
    )
    return submission.result
  }

  return {
    clear() {
      submissions.clear()
      trustCounts.clear()
      nextExpiry = Infinity
    },
    reserve,
    revoke(trustId: string) {
      for (const [token, submission] of submissions) {
        if (submission.trustId === trustId) {
          remove(token, submission)
        }
      }
    },
    submit,
  }
}
