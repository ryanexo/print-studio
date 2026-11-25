export { createPrintConnection } from './client/connection'
export type {
  ConnectionViewHandle,
  ConnectionViewOptions,
  PrintConnection,
} from './client/connection'
export type {
  JobStatus,
  PrintDocument,
  PrinterInfo,
  PrintJob,
  PrintLimits,
  PrintRequest,
  ServiceLimits,
} from './client/contracts'
export { createDesktopClient } from './client/transport'
export {
  DesktopClientError,
  DesktopClientResponseError,
} from './client/transport'
export type {
  ClientTimingOptions,
  ConnectionSnapshot,
  ConnectionState,
  DesktopClient,
  DesktopClientOptions,
  ListJobsOptions,
  PairingResult,
  PaperName,
  PendingSubmission,
  PrintContent,
  Printer,
  Printers,
  PrintOptions,
  PrintSettings,
} from './client/transport'
