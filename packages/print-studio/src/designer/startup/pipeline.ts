import type { StartupStage } from '../types'

export interface StartupTask {
  run(): Promise<void> | void
  stage: StartupStage
}

/** Runs each stage after its progress is painted and stops when the view is disposed. */
export class StartupPipeline {
  constructor(private readonly tasks: readonly StartupTask[]) {}

  async run(
    progress: (stage: StartupStage) => Promise<void> | void,
    signal: AbortSignal,
  ): Promise<void> {
    for (const task of this.tasks) {
      signal.throwIfAborted()
      await progress(task.stage)
      signal.throwIfAborted()
      await task.run()
    }
    signal.throwIfAborted()
  }
}
