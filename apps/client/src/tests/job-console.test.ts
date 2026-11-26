import { describe, expect, it } from 'vitest'

import type { DesktopJob, PrinterInfo } from '../shared/contracts'

import {
  canActOnJob,
  executionSeconds,
  isListedPrinter,
  isResubmitAction,
  jobCategory,
  jobOverviewState,
  jobState,
  printerState,
} from '../renderer/workspace/job-console'

const waiting: DesktopJob = {
  createdAt: 1000,
  id: 'job',
  printerName: 'office',
  sequence: 1,
  source: 'desktop',
  status: 'queued',
  updatedAt: 1000,
  warnings: [],
}
const printer: PrinterInfo = {
  description: '',
  displayName: 'Office',
  isDefault: false,
  name: 'office',
}

describe('print job console', () => {
  it('limits task operations to phases supported by the queue', () => {
    const paused: DesktopJob = { ...waiting, paused: true }
    const canceling: DesktopJob = {
      ...waiting,
      cancelPending: true,
      status: 'rendering',
    }
    const unknown: DesktopJob = {
      ...waiting,
      canReprint: true,
      status: 'unknown',
    }
    expect(jobState(paused)).toBe('paused')
    expect(canActOnJob(waiting, 'pause')).toBe(true)
    expect(canActOnJob(paused, 'resume')).toBe(true)
    expect(canActOnJob(canceling, 'cancel')).toBe(false)
    expect(canActOnJob({ ...waiting, status: 'submitting' }, 'cancel')).toBe(
      false,
    )
    expect(canActOnJob(unknown, 'reprint')).toBe(false)
    expect(canActOnJob(unknown, 'retry')).toBe(true)
    expect(canActOnJob({ ...unknown, canReprint: false }, 'retry')).toBe(false)
    expect(jobCategory(unknown)).toBe('issues')
  })

  it('measures only the client execution stage when a start time is known', () => {
    const job: DesktopJob = {
      ...waiting,
      events: [{ at: 6000, state: 'rendering' }],
      status: 'submitting',
      updatedAt: 8000,
    }
    expect(executionSeconds(waiting, 9000)).toBeUndefined()
    expect(executionSeconds(job, 9000)).toBe(3)
    expect(executionSeconds({ ...job, status: 'submitted' }, 10000)).toBe(2)
  })

  it('groups execution stages consistently while preserving uncertain and canceled states', () => {
    expect(jobOverviewState(waiting)).toBe('waiting')
    expect(jobOverviewState({ ...waiting, paused: true })).toBe('waiting')
    expect(jobOverviewState({ ...waiting, cancelPending: true })).toBe(
      'waiting',
    )
    expect(jobOverviewState({ ...waiting, status: 'rendering' })).toBe(
      'running',
    )
    expect(
      jobOverviewState({
        ...waiting,
        cancelPending: true,
        status: 'rendering',
      }),
    ).toBe('running')
    expect(jobOverviewState({ ...waiting, status: 'submitting' })).toBe(
      'running',
    )
    expect(jobOverviewState({ ...waiting, status: 'submitted' })).toBe(
      'submitted',
    )
    expect(jobOverviewState({ ...waiting, status: 'failed' })).toBe('failed')
    expect(jobOverviewState({ ...waiting, status: 'unknown' })).toBe('unknown')
    expect(jobOverviewState({ ...waiting, status: 'canceled' })).toBe(
      'canceled',
    )
  })

  it('distinguishes an enumerated queue from reported device issues', () => {
    expect(printerState(printer, false)).toBe('unverified')
    expect(printerState(undefined, true)).toBe('missing')
    expect(printerState(printer, true)).toBe('available')
    expect(
      printerState(
        { ...printer, options: { 'printer-state-reasons': 'offline-error' } },
        true,
      ),
    ).toBe('offline')
    expect(
      printerState(
        {
          ...printer,
          options: { 'printer-state-reasons': 'media-empty-warning' },
        },
        true,
      ),
    ).toBe('paper')
    expect(
      printerState({ ...printer, options: { 'printer-state': '5' } }, true),
    ).toBe('attention')
  })

  it('requires a confirmed matching printer for resubmission', () => {
    expect(isListedPrinter('office', [printer], true)).toBe(true)
    expect(isListedPrinter('office', [printer], false)).toBe(false)
    expect(isListedPrinter('removed', [printer], true)).toBe(false)
    expect(isListedPrinter('', [printer], true)).toBe(false)
    expect(isResubmitAction('retry')).toBe(true)
    expect(isResubmitAction('reprint')).toBe(true)
    expect(isResubmitAction('remove')).toBe(false)
  })
})
