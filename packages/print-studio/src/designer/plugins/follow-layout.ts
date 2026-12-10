import type { DesignerPlugin } from './internal-plugin'

import { computeFollowLayout } from '../../core/follow-layout'

/** 跟随块布局插件：注册 `follow` 布局策略，元素移动或变形后同步跟随块间隙并重排布局。 */
export const followLayoutPlugin: DesignerPlugin = {
  name: 'builtin:follow-layout',
  setup(ctx) {
    const store = ctx.store()
    const unregister = store.layout.register(
      'follow',
      (document, movedElementIds, reshapedElementIds) => {
        if (movedElementIds.length > 0 || reshapedElementIds.length > 0) {
          store.followBlock.syncGaps(movedElementIds, reshapedElementIds)
        }

        return computeFollowLayout(document, ctx.elements)
      },
    )
    store.layout.apply()
    if (!store.history.canUndo && !store.history.canRedo) {
      store.history.reset()
    } else {
      store.history.commit()
    }
    return unregister
  },
}
