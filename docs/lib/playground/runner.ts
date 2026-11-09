export interface RunnerCaseResult {
  lines?: string[]
  summary?: string
  html?: string
}

export interface RunnerCase {
  id: string
  label: string
  run: () =>
    | Promise<RunnerCaseResult | string | void>
    | RunnerCaseResult
    | string
    | void
}
