export { createPrintConnection } from './client/connection'
export type {
  ConnectionViewHandle,
  ConnectionViewOptions,
  PrintConnection,
} from './client/connection'
export type {
  JobStatus,
  PrinterInfo,
  PrintJob,
  PrintRequest,
} from './client/contracts'
export { createDesktopClient } from './client/transport'
export {
  DesktopClientError,
  DesktopClientResponseError,
} from './client/transport'
export type {
  ConnectionSnapshot,
  ConnectionState,
  DesktopClientOptions,
} from './client/transport'
