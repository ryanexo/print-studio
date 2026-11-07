import { computeFollowLayout } from '@/core/follow-layout'

import type { DesignerPlugin } from './types'

export const followLayoutPlugin: DesignerPlugin = {
  name: 'builtin:follow-layout',
  setup(ctx) {
    const store = ctx.store()
    const unregister = store.layout.register('follow', computeFollowLayout)
    store.layout.apply()
    if (!store.history.canUndo && !store.history.canRedo) {
      store.history.reset()
    } else {
      store.history.commit()
    }
    return unregister
  },
}
