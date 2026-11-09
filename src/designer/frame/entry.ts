import 'tdesign-vue-next/dist/tdesign.css'

import '@/styles/tdesign-theme.css'
import '@/styles/main.css'

import type { DesignerFrameBridge } from './host'

import { mountDesignerView } from './view'

const bridge = (
  window as unknown as { __PRINT_STUDIO_FRAME__: DesignerFrameBridge }
).__PRINT_STUDIO_FRAME__

bridge.start(mountDesignerView)
