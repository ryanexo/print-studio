import { describe, expect, it } from 'vitest'

import { searchWorkspaceCommands } from '../renderer/services/commands'

describe('workspace commands', () => {
  it('includes navigation and useful actions in the unfiltered command list', () => {
    expect(searchWorkspaceCommands('', false).map((item) => item.id)).toEqual(
      expect.arrayContaining([
        'overview',
        'job-issues',
        'pairing',
        'reconnect',
        'refresh-printers',
      ]),
    )
  })

  it('finds recovery commands by intent and navigation commands by label', () => {
    expect(
      searchWorkspaceCommands('重试', false).map((item) => item.id),
    ).toEqual(['job-issues'])
    expect(searchWorkspaceCommands('任务历史', false)[0]?.id).toBe('history')
    expect(searchWorkspaceCommands('进行中任务', false)[0]?.id).toBe('queue')
  })

  it('prioritizes recent commands only in unfiltered full search and excludes developer commands', () => {
    const recent = ['devtools', 'refresh-printers', 'overview'] as const
    expect(
      searchWorkspaceCommands('', false, { recent })
        .slice(0, 2)
        .map((item) => item.id),
    ).toEqual(['refresh-printers', 'overview'])
    expect(searchWorkspaceCommands('打印任务', false, { recent })[0]?.id).toBe(
      'jobs',
    )
    expect(
      searchWorkspaceCommands('', false, { recent }).some(
        (item) => item.id === 'devtools',
      ),
    ).toBe(false)
  })
})
