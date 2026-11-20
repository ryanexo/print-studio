import type { StartupStage as LoadingStage } from '@/designer/components/startup/startup-loading'

import type { StartupContext } from './context'

export interface StartupStage {
  progress?: LoadingStage
  run(context: StartupContext): Promise<void> | void
}

/** 顺序执行阶段；阶段实现只负责初始化，回滚由生命周期统一处理。 */
export class StartupPipeline {
  constructor(private readonly stages: readonly StartupStage[]) {}

  async run(context: StartupContext): Promise<void> {
    try {
      for (const stage of this.stages) {
        if (stage.progress) {
          await context.loading?.showStage(stage.progress)
        }

        await stage.run(context)
      }
    } catch (error) {
      context.loading?.fail()
      context.lifecycle.rollback(error)
    }
  }
}
