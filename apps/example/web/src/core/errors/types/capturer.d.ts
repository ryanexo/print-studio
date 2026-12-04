export type Resolvable = unknown

export interface IErrorCapturer {
  capture(error: Resolvable, context: CaptureContext): boolean
}

export type ErrorSource = 'runtime' | 'vue'

export interface CaptureSource {
  column?: number
  file?: string
  line?: number
  source: ErrorSource
  timestamp: number
  traceId?: string
}

export type RuntimeErrorContext = CaptureSource & {
  promise: boolean
  source: 'runtime'
}

export type VueErrorContext = CaptureSource & {
  component?: string
  name?: string
  source: 'vue'
  timing: string
}

export type CaptureContext = RuntimeErrorContext | VueErrorContext
