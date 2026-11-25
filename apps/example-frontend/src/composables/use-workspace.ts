import type {
  DesignerConfig,
  ProductionOrder,
  TemplateComponent,
} from '@printstack/example-contracts'

import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

import type { ApiTemplateSummary } from '../api'
import type { OrderListResult } from '../api/order/types/params'
import type { QueryResult } from '../core/http-client'

import { componentApi, designerConfigApi, orderApi, templateApi } from '../api'
import { errorMessage, errorRuntime } from '../core/errors/runtime'
import { trans } from '../locales'
import { useDesktopPrint } from './use-desktop-print'
import { usePrintWorkflow } from './use-print-workflow'
import { useTemplateEditor } from './use-template-editor'

export function useWorkspace() {
  type PageKey = 'orders' | 'templates'

  const activePage = ref<PageKey>('templates')
  const desktop = useDesktopPrint()
  const templates = ref<ApiTemplateSummary[]>([])
  const components = ref<TemplateComponent[]>([])
  const orders = ref<ProductionOrder[]>([])
  const notice = ref('')
  const templateKeyword = ref('')
  const orderKeyword = ref('')
  const statusFilter = ref('')
  const selectedOrderIds = ref<string[]>([])
  const printOrders = ref<ProductionOrder[]>([])
  const selectedTemplateId = ref('')
  const editorVisible = ref(false)
  const editorContainer = ref<HTMLElement>()
  const previewContainer = ref<HTMLElement>()
  const printDialogVisible = ref(false)
  const previewVisible = ref(false)
  const printLoading = ref(false)
  const designerLoading = ref(false)
  const previewWarnings = ref<string[]>([])
  const designerConfig = ref<DesignerConfig>()
  const editorName = ref('')
  let orderRequest: QueryResult<OrderListResult> | undefined
  let noticeTimer: number | undefined

  const filteredTemplates = computed(() => {
    const keyword = templateKeyword.value.trim().toLowerCase()
    if (!keyword) {
      return templates.value
    }
    return templates.value.filter((template) => {
      return `${template.name} ${template.description}`
        .toLowerCase()
        .includes(keyword)
    })
  })

  const allOrdersSelected = computed(() => {
    return (
      orders.value.length > 0 &&
      selectedOrderIds.value.length === orders.value.length
    )
  })

  const selectedOrders = computed(() => {
    return orders.value.filter((order) =>
      selectedOrderIds.value.includes(order.id),
    )
  })

  const selectedTemplate = computed(() => {
    return templates.value.find(
      (template) => template.id === selectedTemplateId.value,
    )
  })

  function clearError(): void {
    errorMessage.value = ''
  }

  function showNotice(message: string): void {
    window.clearTimeout(noticeTimer)
    notice.value = message
    noticeTimer = window.setTimeout(() => {
      notice.value = ''
    }, 2800)
  }

  async function loadTemplates(): Promise<void> {
    const result = await templateApi.list().result
    templates.value = result.items
    if (!result.items.some((item) => item.id === selectedTemplateId.value)) {
      selectedTemplateId.value = result.items[0]?.id ?? ''
    }
  }

  async function refreshOrders(): Promise<void> {
    orderRequest?.abort()
    const query = orderApi.list({
      keyword: orderKeyword.value,
      status: statusFilter.value,
    })
    orderRequest = query
    clearError()

    try {
      const result = await query.result
      if (query.signal.aborted) {
        return
      }
      const matchingIds = new Set(result.items.map((order) => order.id))
      orders.value = result.items
      selectedOrderIds.value = selectedOrderIds.value.filter((id) =>
        matchingIds.has(id),
      )
    } catch (error) {
      if (!query.signal.aborted) {
        await errorRuntime.capture(error, { source: 'example.orders' })
      }
    } finally {
      if (orderRequest === query) {
        orderRequest = undefined
      }
    }
  }

  async function resetOrders(): Promise<void> {
    orderKeyword.value = ''
    statusFilter.value = ''
    await refreshOrders()
  }

  async function loadComponents(): Promise<void> {
    const result = await componentApi.list().result
    components.value = result.items
  }

  async function loadDesignerConfig(): Promise<void> {
    designerConfig.value = await designerConfigApi.get().result
  }

  async function loadData(): Promise<void> {
    clearError()
    try {
      await Promise.all([
        loadTemplates(),
        refreshOrders(),
        loadComponents(),
        loadDesignerConfig(),
      ])
    } catch (error) {
      await errorRuntime.capture(error, { source: 'example.workspace' })
    }
  }

  function selectPage(page: PageKey): void {
    activePage.value = page
    if (page === 'orders' && orders.value.length === 0 && !orderRequest) {
      void refreshOrders()
    }
  }

  const editorActions = useTemplateEditor({
    clearError,
    designerConfig,
    designerLoading,
    editorContainer,
    editorName,
    editorVisible,
    errors: errorRuntime,
    loadDesignerConfig,
    loadTemplates,
    showNotice,
  })
  const {
    closeTemplateEditor,
    createTemplate,
    disposeEditor,
    openTemplateEditor,
    removeTemplate,
  } = editorActions

  const printActions = usePrintWorkflow({
    allOrdersSelected,
    clearError,
    desktopClient: desktop.client,
    errors: errorRuntime,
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
  })
  const {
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
  } = printActions

  function formatNumber(value: number): string {
    return value.toLocaleString('zh-CN')
  }

  onMounted(() => {
    void loadData()
  })

  onBeforeUnmount(() => {
    window.clearTimeout(noticeTimer)
    orderRequest?.abort()
    disposePrint()
    disposeEditor()
  })

  return {
    activePage,
    allOrdersSelected,
    clearError,
    closePreview,
    closePrintDialog,
    closeTemplateEditor,
    components,
    createTemplate,
    designerLoading,
    desktop,
    desktopSubmitting,
    editorContainer,
    editorName,
    editorTitle: computed(() =>
      editorName.value
        ? trans('editor.editTitle', { name: editorName.value })
        : trans('editor.newTitle'),
    ),
    editorVisible,
    errorMessage,
    filteredTemplates,
    formatNumber,
    loadOrders: refreshOrders,
    notice,
    openPrintDialog,
    openTemplateEditor,
    orderKeyword,
    orders,
    previewContainer,
    previewVisible,
    previewWarnings,
    printAll,
    printDialogVisible,
    printLoading,
    printOrders,
    printSelected,
    printWithDesktop,
    removeTemplate,
    renderPrintPreview,
    resetOrders,
    selectedOrderIds,
    selectedTemplateId,
    selectPage,
    statusFilter,
    templateKeyword,
    templates,
    toggleAllOrders,
    toggleOrder,
  }
}
