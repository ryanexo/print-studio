import type {
  DesktopJob,
  DesktopJobAttempt,
  DesktopJobEvent,
  JobAttemptStatus,
  JobEventType,
} from '../../../shared/contracts'

import { jobState } from '../../services/job-console'

/** 图标及标签对应的执行进度。 */
type TimelineVisual = {
  icon: 'alert' | 'check' | 'clock' | 'close' | 'refresh'
  phase?: 'complete' | 'incomplete' | 'unknown'
  tone: 'default' | 'error' | 'primary' | 'success' | 'warning'
}

const executionPhases = [
  'rendering',
  'previewing',
  'submitting',
  'submitted',
] as const

/** 根据结果显示已结束的事件和独立执行尝试。 */
function resultVisual(status: JobAttemptStatus | JobEventType): TimelineVisual {
  switch (status) {
    case 'canceled':
      return { icon: 'close', tone: 'default' }
    case 'cancelPending':
    case 'interrupted':
    case 'paused':
    case 'unknown':
      return { icon: 'alert', tone: 'warning' }
    case 'failed':
      return { icon: 'close', tone: 'error' }
    case 'previewing':
    case 'rendering':
    case 'submitting':
      return { icon: 'refresh', tone: 'primary' }
    case 'resumed':
    case 'submitted':
    case 'updated':
      return { icon: 'check', tone: 'success' }
    default:
      return { icon: 'clock', tone: 'default' }
  }
}

/** 仅在同一次尝试有后续阶段证据时，将历史执行阶段标为完成。 */
function eventVisual(
  event: DesktopJobEvent,
  current: boolean,
  events: DesktopJobEvent[],
  attempt: DesktopJobAttempt | undefined,
  queueOutcome: JobEventType | undefined,
): TimelineVisual {
  if (event.eventType === 'queued' && !current) {
    if (queueOutcome === 'rendering') {
      return { icon: 'check', phase: 'complete', tone: 'success' }
    }
    if (queueOutcome === 'canceled') {
      return { icon: 'close', phase: 'incomplete', tone: 'default' }
    }
    return { icon: 'alert', phase: 'unknown', tone: 'warning' }
  }

  const phaseIndex = executionPhases.findIndex(
    (phase) => phase === event.eventType,
  )
  if (phaseIndex < 0 || event.eventType === 'submitted' || current) {
    return resultVisual(event.eventType)
  }

  const progressed =
    Boolean(event.attemptId) &&
    (events.some(
      (later) =>
        later.id > event.id &&
        executionPhases.findIndex((phase) => phase === later.eventType) >
          phaseIndex,
    ) ||
      executionPhases.findIndex((phase) => phase === attempt?.status) >
        phaseIndex)
  if (progressed) {
    return { icon: 'check', phase: 'complete', tone: 'success' }
  }
  if (
    attempt &&
    ['canceled', 'failed', 'interrupted'].includes(attempt.status)
  ) {
    return { icon: 'close', phase: 'incomplete', tone: 'default' }
  }
  return { icon: 'alert', phase: 'unknown', tone: 'warning' }
}

/** 关联任务事件和尝试，并按时间倒序生成时间线节点。 */
export function buildExecutionTimeline(
  job: DesktopJob,
  attempts: DesktopJobAttempt[],
  jobEvents: DesktopJobEvent[],
) {
  const remaining = new Map(attempts.map((attempt) => [attempt.id, attempt]))
  const attemptById = new Map(remaining)
  const events = [...jobEvents].sort((a, b) => b.id - a.id)
  const eventsByAttempt = new Map<string, DesktopJobEvent[]>()
  for (const event of events) {
    if (!event.attemptId) {
      continue
    }
    const group = eventsByAttempt.get(event.attemptId)
    if (group) {
      group.push(event)
    } else {
      eventsByAttempt.set(event.attemptId, [event])
    }
  }
  let queueOutcome: JobEventType | undefined
  const currentId = events.find(
    (event) => event.eventType === jobState(job),
  )?.id
  const nodes = events.map((event) => {
    const attempt = event.attemptId ? remaining.get(event.attemptId) : undefined
    if (attempt) {
      remaining.delete(attempt.id)
    }
    const visual = eventVisual(
      event,
      event.id === currentId,
      event.attemptId ? (eventsByAttempt.get(event.attemptId) ?? []) : [],
      event.attemptId ? attemptById.get(event.attemptId) : undefined,
      queueOutcome,
    )
    if (
      event.eventType === 'rendering' ||
      event.eventType === 'canceled' ||
      event.eventType === 'queued'
    ) {
      queueOutcome = event.eventType
    }
    return {
      attempt,
      current: event.id === currentId,
      event,
      key: `event-${event.id}`,
      time: event.timestamp,
      visual,
    }
  })
  const unlinked = [...remaining.values()].map((attempt) => {
    return {
      attempt,
      current: false,
      event: undefined,
      key: `attempt-${attempt.id}`,
      time: attempt.finishedAt ?? attempt.startedAt,
      visual: resultVisual(attempt.status),
    }
  })
  return [...nodes, ...unlinked].sort((a, b) => b.time - a.time)
}
