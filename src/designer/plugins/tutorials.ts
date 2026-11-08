import { trans } from '@/locales/runtime'

import type { DesignerPlugin } from './types'

export const tutorialsPlugin: DesignerPlugin = {
  name: 'builtin:tutorials',
  setup(ctx) {
    const dispose = ctx.commands.registerScoped([
      {
        id: 'tutorial.start',
        run: (_ctx, id) => {
          if (typeof id === 'string') {
            ctx.store().tutorial.start(id)
          }
        },
        get title() {
          return trans('designer.tutorial.start')
        },
      },
      {
        id: 'tutorial.next',
        run: () => ctx.store().tutorial.next(),
        get title() {
          return trans('designer.tutorial.next')
        },
      },
      {
        id: 'tutorial.exit',
        run: () => ctx.store().tutorial.requestFinish(),
        get title() {
          return trans('designer.tutorial.exit')
        },
      },
      {
        id: 'tutorial.finish',
        run: (_ctx, keep) => ctx.store().tutorial.finish(keep === true),
        get title() {
          return trans('designer.tutorial.finish')
        },
      },
    ])
    return () => {
      ctx.store().tutorial.finish(false)
      ctx.store().tutorial.close()
      dispose()
    }
  },
}
