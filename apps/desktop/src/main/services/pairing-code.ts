import { randomInt } from 'node:crypto'

/** 生成的一次性配对码及其过期时间。 */
export interface PairingCode {
  code: string
  expiresAt: number
}

/** 配对码有效期。 */
export const PAIRING_CODE_TTL_MS = 120_000
/** 同一配对码累计错误尝试达到上限后作废。 */
export const MAX_PAIRING_ATTEMPTS = 5

/**
 * 管理单张有效配对码：生成即替换旧码，过期或用后失效；
 * 错误尝试按码累计，达到上限后作废，防止跨来源试错。
 */
export function createPairingCodeService(
  now: () => number = Date.now,
  onChange?: () => void,
) {
  let active: undefined | { attempts: number; code: string; expiresAt: number }
  let timer: ReturnType<typeof setTimeout> | undefined

  /** 清除有效配对码并通知快照变化。 */
  function clear(): void {
    if (!active) {
      return
    }
    active = undefined
    clearTimeout(timer)
    timer = undefined
    onChange?.()
  }

  /** 在有效期结束时使配对码失效。 */
  function scheduleExpiry(): void {
    if (!active) {
      return
    }
    timer = setTimeout(
      () => {
        if (!active) {
          return
        }
        if (now() < active.expiresAt) {
          scheduleExpiry()
        } else {
          clear()
        }
      },
      Math.max(0, active.expiresAt - now()),
    )
  }

  /** 生成新码并替换上一次配对码。 */
  function create(): PairingCode {
    clearTimeout(timer)
    const next = {
      attempts: 0,
      code: randomInt(0, 1_000_000).toString().padStart(6, '0'),
      expiresAt: now() + PAIRING_CODE_TTL_MS,
    }
    active = next
    scheduleExpiry()
    onChange?.()
    return { code: next.code, expiresAt: next.expiresAt }
  }

  /** 读取仍有效的配对码；过期时清除并返回 `null`。 */
  function current(): null | PairingCode {
    if (active && now() >= active.expiresAt) {
      clear()
    }
    return active ? { code: active.code, expiresAt: active.expiresAt } : null
  }

  /** 校验配对码；正确时消费该码，错误时累计尝试次数。 */
  function verify(code: string): boolean {
    const candidate = active
    if (!candidate || now() >= candidate.expiresAt) {
      clear()
      return false
    }
    if (candidate.code !== code) {
      candidate.attempts += 1
      if (candidate.attempts >= MAX_PAIRING_ATTEMPTS) {
        clear()
      }
      return false
    }
    clear()
    return true
  }

  /** 停止定时器并释放配对码。 */
  function dispose(): void {
    clearTimeout(timer)
    timer = undefined
    active = undefined
  }

  return { create, current, dispose, verify }
}

/** 配对码服务类型，供注入方声明结构。 */
export type PairingCodeService = ReturnType<typeof createPairingCodeService>
