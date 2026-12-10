import type { DesignerPlugin } from './internal-plugin'

import { trans } from '../../locales/runtime'
import { builtinTutorials } from '../tutorials/builtins'
import { buildTutorialOperations } from '../tutorials/screenplay'

/** 教程插件：注册教程播放命令（开始、翻页、退出、结束），卸载时结束并关闭进行中的教程。 */
export const tutorialsPlugin: DesignerPlugin = {
  name: 'builtin:tutorials',
  setup(ctx) {
    const dispose = ctx.commands.registerScoped([
      {
        id: 'tutorial.start',
        run: (_ctx, id) => {
          if (typeof id === 'string') {
            const course = builtinTutorials.find((entry) => entry.id === id)
            if (course) {
              ctx
                .store()
                .tutorial.start(id, () =>
                  buildTutorialOperations(course, ctx.elements.get('text')),
                )
            }
          }
        },
        get title() {
          return trans('designer.tutorial.start')
        },
      },
      {
        id: 'tutorial.activateEvenPage',
        run: () => {
          const store = ctx.store()
          const page = store.template.editingTemplate?.evenPage
          if (page) {
            store.scope.activate(page.id)
          }
        },
        get title() {
          return trans('designer.tutorialPlayback.switchPageTitle')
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
