import type { ProductionOrder } from '@printstack/example-contracts'
import type { DesktopClient } from '@printstack/print-protocol/web'
import type { ErrorRuntime } from '@printstack/print-studio'
import type { PreviewHandle } from '@printstack/print-studio/printer'
import type { ComputedRef, Ref } from 'vue'

import { createPrinter } from '@printstack/print-studio/printer'
import { ref } from 'vue'

import type { ApiTemplateSummary } from '../api'

import { orderApi, templateApi } from '../api'
import { trans } from '../locales'

interface Dependencies {
  allOrdersSelected: ComputedRef<boolean>
  clearError(): void
  desktopClient: DesktopClient
  errors: ErrorRuntime
  orders: Ref<ProductionOrder[]>
  previewContainer: Ref<HTMLElement | undefined>
  previewVisible: Ref<boolean>
  previewWarnings: Ref<string[]>
  printDialogVisible: Ref<boolean>
  printLoading: Ref<boolean>
  printOrders: Ref<ProductionOrder[]>
  selectedOrderIds: Ref<string[]>
  selectedOrders: ComputedRef<ProductionOrder[]>
  selectedTemplate: ComputedRef<ApiTemplateSummary | undefined>
  showNotice(message: string): void
}

export function usePrintWorkflow(dependencies: Dependencies) {
  const {
    allOrdersSelected,
    clearError,
    desktopClient,
    errors,
    orders,
    previewContainer,
    previewVisible,
    previewWarnings,
    printDialogVisible,
    printLoading,
    printOrders,
    selectedOrderIds,
    selectedOrders,
    selectedTemplate,
    showNotice,
  } = dependencies
  const printer = createPrinter({ errors })
  const desktopSubmitting = ref(false)
  let previewHandle: PreviewHandle | undefined
  let printRequest: AbortController | undefined
  let allOrdersRequest: AbortController | undefined

  function toggleOrder(orderId: string): void {
    if (selectedOrderIds.value.includes(orderId)) {
      selectedOrderIds.value = selectedOrderIds.value.filter(
        (id) => id !== orderId,
      )
      return
    }
    selectedOrderIds.value = [...selectedOrderIds.value, orderId]
  }

  function toggleAllOrders(): void {
    selectedOrderIds.value = allOrdersSelected.value
      ? []
      : orders.value.map((order) => order.id)
  }

  function showPrintDialog(records: ProductionOrder[]): void {
    closePreview()
    clearError()
    printOrders.value = records
    printDialogVisible.value = true
  }

  function openPrintDialog(): void {
    if (selectedOrders.value.length === 0) {
      showNotice(trans('print.selectOrders'))
      return
    }
    allOrdersRequest?.abort()
    showPrintDialog([...selectedOrders.value])
  }

  async function printAll(): Promise<void> {
    allOrdersRequest?.abort()
    const request = new AbortController()
    allOrdersRequest = request
    clearError()

    try {
      const result = await orderApi.list(undefined, { signal: request.signal })
        .result
      if (request.signal.aborted) {
        return
      }
      if (result.items.length === 0) {
        showNotice(trans('print.noOrders'))
        return
      }
      showPrintDialog(result.items)
    } catch (error) {
      if (!request.signal.aborted) {
        await errors.capture(error, { source: 'example.print.orders' })
      }
    } finally {
      if (allOrdersRequest === request) {
        allOrdersRequest = undefined
      }
    }
  }

  function closePrintDialog(): void {
    closePreview()
    printDialogVisible.value = false
  }

  function closePreview(): void {
    printRequest?.abort()
    printRequest = undefined
    previewHandle?.close()
    previewHandle = undefined
    previewVisible.value = false
    previewWarnings.value = []
    printLoading.value = false
  }

  async function runOutput(
    mode: 'desktop' | 'preview' | 'print',
  ): Promise<void> {
    const template = selectedTemplate.value
    const records = printOrders.value
    if (!template || records.length === 0) {
      showNotice(trans('print.selectTemplateAndOrders'))
      return
    }
    if (
      printRequest ||
      (mode === 'desktop' && desktopClient.getStatus().state !== 'connected')
    ) {
      return
    }

    if (mode === 'preview') {
      closePreview()
    }
    const request = new AbortController()
    printRequest = request
    printLoading.value = true
    desktopSubmitting.value = mode === 'desktop'
    clearError()

    try {
      const fullTemplate = await templateApi.get(template.id, {
        signal: request.signal,
      }).result
      request.signal.throwIfAborted()
      if (mode === 'desktop') {
        const job = await desktopClient.submit({
          input: { records },
          template: fullTemplate.document,
        })
        if (!request.signal.aborted) {
          previewWarnings.value = job.warnings
          showNotice(trans('desktop.jobAccepted', { id: job.id }))
        }
        return
      }
      if (mode === 'print') {
        const result = await printer.print(
          fullTemplate.document,
          { records },
          { signal: request.signal, target: 'browser' },
        )
        if (!request.signal.aborted) {
          previewWarnings.value = result.warnings
          showNotice(trans('print.dialogOpened'))
        }
        return
      }

      const container = previewContainer.value
      if (!container) {
        throw new Error('Print preview mount target is missing')
      }
      const handle = await printer.preview(
        fullTemplate.document,
        { records },
        { container, signal: request.signal, timeoutMs: 30000 },
      )
      if (request.signal.aborted) {
        handle.close()
        return
      }
      previewHandle = handle
      previewWarnings.value = handle.warnings
      previewVisible.value = true
    } catch (error) {
      if (!request.signal.aborted) {
        await errors.capture(error, { source: `example.print.${mode}` })
      }
    } finally {
      if (printRequest === request) {
        printRequest = undefined
        printLoading.value = false
        desktopSubmitting.value = false
      }
    }
  }

  function renderPrintPreview(): Promise<void> {
    return runOutput('preview')
  }

  function printSelected(): Promise<void> {
    return runOutput('print')
  }

  function printWithDesktop(): Promise<void> {
    return runOutput('desktop')
  }

  function disposePrint(): void {
    allOrdersRequest?.abort()
    closePrintDialog()
    printer.dispose()
  }

  return {
    closePreview,
    closePrintDialog,
    desktopSubmitting,
    disposePrint,
    openPrintDialog,
    printAll,
    printSelected,
    printWithDesktop,
    renderPrintPreview,
    toggleAllOrders,
    toggleOrder,
  }
}
