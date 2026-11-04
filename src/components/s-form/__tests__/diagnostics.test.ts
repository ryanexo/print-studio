import { afterEach, describe, expect, it } from 'vitest'

import {
  getSFormDiagnostics,
  reportError,
  reportWarning,
  resetSFormDiagnostics,
  setSFormDiagnostics,
} from '../diagnostics'

afterEach(() => {
  resetSFormDiagnostics()
})

describe('setSFormDiagnostics', () => {
  it('reportError 经替换通道输出', () => {
    const errors: string[] = []
    setSFormDiagnostics({
      error(message) {
        errors.push(message)
      },
      warn() {},
    })
    reportError('boom')
    expect(errors).toEqual(['boom'])
  })

  it('开发环境下 reportWarning 经替换通道输出（vitest 环境恒为 DEV）', () => {
    const warnings: string[] = []
    setSFormDiagnostics({
      error() {},
      warn(message) {
        warnings.push(message)
      },
    })
    reportWarning('careful')
    expect(warnings).toEqual(['careful'])
  })

  it('替换通道收到原始消息（默认 console 通道才附加 [s-form] 前缀）', () => {
    const errors: string[] = []
    setSFormDiagnostics({
      error(message) {
        errors.push(message)
      },
      warn() {},
    })
    reportError('plain message')
    expect(errors).toEqual(['plain message'])
  })

  it('getSFormDiagnostics 返回当前通道，reset 恢复默认', () => {
    const channel = {
      error() {},
      warn() {},
    }
    setSFormDiagnostics(channel)
    expect(getSFormDiagnostics()).toBe(channel)

    resetSFormDiagnostics()
    expect(getSFormDiagnostics()).not.toBe(channel)
  })
})
