import type {
  DesignerConfig,
  ProductionOrder,
  TemplateComponent,
} from '@printstack/example-contracts'

import { createErrorRuntime, trans } from '@printstack/print-studio'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

import type { ApiTemplateSummary } from '../api'

import {
  getDesignerConfig,
  listComponents,
  listOrders,
  listTemplates,
} from '../api'
import { usePrintWorkflow } from './use-print-workflow'
import { useTemplateEditor } from './use-template-editor'

export function useWorkspace() {
  type PageKey = 'orders' | 'templates'

  const activePage = ref<PageKey>('templates')
  const templates = ref<ApiTemplateSummary[]>([])
  const components = ref<TemplateComponent[]>([])
  const orders = ref<ProductionOrder[]>([])
  const notice = ref('')
  const errorMessage = ref('')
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
  let orderRequest: AbortController | undefined
  let noticeTimer: number | undefined

  const errors = createErrorRuntime({
    report(event) {
      if (
        event.error instanceof DOMException &&
        event.error.name === 'AbortError'
      ) {
        return
      }

      errorMessage.value =
        event.error instanceof Error ? event.error.message : String(event.error)
    },
  })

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
    const items = await listTemplates()
    templates.value = items
    if (!items.some((item) => item.id === selectedTemplateId.value)) {
      selectedTemplateId.value = items[0]?.id ?? ''
    }
  }

  async function refreshOrders(): Promise<void> {
    orderRequest?.abort()
    const request = new AbortController()
    orderRequest = request
    clearError()

    try {
      const items = await listOrders(
        {
          keyword: orderKeyword.value,
          status: statusFilter.value,
        },
        request.signal,
      )
      if (request.signal.aborted) {
        return
      }
      const matchingIds = new Set(items.map((order) => order.id))
      orders.value = items
      selectedOrderIds.value = selectedOrderIds.value.filter((id) =>
        matchingIds.has(id),
      )
    } catch (error) {
      if (!request.signal.aborted) {
        await errors.capture(error, { source: 'example.orders' })
      }
    } finally {
      if (orderRequest === request) {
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
    components.value = await listComponents()
  }

  async function loadDesignerConfig(): Promise<void> {
    designerConfig.value = await getDesignerConfig()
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
      await errors.capture(error, { source: 'example.workspace' })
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
    errors,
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
  })
  const {
    closePreview,
    closePrintDialog,
    disposePrint,
    openPrintDialog,
    printAll,
    printSelected,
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
    editorContainer,
    editorName,
    editorTitle: computed(() =>
      editorName.value
        ? trans('example.editor.editTitle', { name: editorName.value })
        : trans('example.editor.newTitle'),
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
