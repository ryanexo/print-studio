import { createButtonGroup } from '@printstack/ui/components'

import { withPopupLayer } from '@/components/popup-layer/with-popup-layer'
import { useClassPrefix } from '@/composables/use-class-prefix'

export default createButtonGroup({ useClassPrefix, withPopupLayer })
