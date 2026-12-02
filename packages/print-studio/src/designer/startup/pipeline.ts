import type { StartupStage } from '../types'

/** 启动流水线中的单个阶段任务。 */
export interface StartupTask {
  /** 执行该阶段的初始化逻辑 */
  run(): Promise<void> | void
  /** 任务所属的启动阶段标识 */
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
