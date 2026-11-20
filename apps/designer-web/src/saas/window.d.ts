import type { SaasAppOptions } from './index'

declare global {
  interface Window {
    __PRINT_STUDIO_SAAS__?: SaasAppOptions
  }
}
