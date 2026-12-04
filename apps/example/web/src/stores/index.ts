import { createPinia } from 'pinia'
import { createPersistedState } from 'pinia-plugin-persistedstate'

import { storage, storageSerializer } from '@/core/storage'

export { useLayoutStore } from './modules/layout-store'

export const pinia = createPinia().use(
  createPersistedState({
    serializer: storageSerializer,
    storage: storage.serialized,
  }),
)
