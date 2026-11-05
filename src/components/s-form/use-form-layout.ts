import type { VNodeChild } from 'vue'

import { computed, h, nextTick, ref } from 'vue'

import { trans } from '@/locales/runtime'

import type {
  SFormGroupSchema,
  SFormLayoutConfig,
  SFormLayoutHandle,
  SFormLayoutItem,
  SFormLayoutType,
  SFormSchema,
  SFormSchemaNode,
  SFormValidateResult,
} from './types'

import { reportError } from './diagnostics'
import FieldRenderer from './FieldRenderer'
import { getSFormLayout } from './registry'
import { resolveNodeId } from './schema'
import {
  buildAncestorGroups,
  executeRevealChain,
  isGroupSchemaNode,
  scrollFieldIntoView,
} from './utils'

function normalizeLayoutConfig(
  config: SFormLayoutConfig | SFormLayoutType | undefined,
): SFormLayoutConfig {
  if (config == null) {
    return { type: 'grid' }
  }
  if (typeof config === 'string') {
    return { type: config } as SFormLayoutConfig
  }
  return config
}

function resolveLayout(
  config: SFormLayoutConfig | SFormLayoutType | undefined,
): {
  component: ReturnType<typeof getSFormLayout>
  params: Record<string, unknown>
} {
  const normalized = normalizeLayoutConfig(config)
  const component = getSFormLayout(normalized.type)
  if (!component) {
    reportError(
      trans('components.useFormLayout.unregisteredLayout', {
        layoutType: normalized.type,
      }),
    )
  }
  if (!('params' in normalized)) {
    const { type: _type, ...params } = normalized
    return { component, params }
  }

  return {
    component,
    params: (normalized.params ?? {}) as Record<string, unknown>,
  }
}

export function useFormLayout(config: {
  getFormElement(): HTMLElement | undefined
  getLayout(): SFormLayoutConfig | SFormLayoutType | undefined
  getSchema(): SFormSchema
  isHidden(node: SFormSchemaNode): boolean
}) {
  const layoutRef = ref<null | SFormLayoutHandle>(null)
  const groupHandles = new Map<string, SFormLayoutHandle>()
  const rootLayout = computed(() => resolveLayout(config.getLayout()))
  const ancestorGroups = computed(() => buildAncestorGroups(config.getSchema()))
  const layoutItems = computed(() => buildLayoutItems(config.getSchema()))

  function renderGroup(node: SFormGroupSchema, id: string): VNodeChild {
    const { component, params } = resolveLayout(node.group.layout)
    if (!component) {
      return null
    }

    return h(component, {
      items: buildLayoutItems(node.group.children),
      ref: (instance: unknown) => {
        if (instance) {
          groupHandles.set(id, instance as SFormLayoutHandle)
        } else {
          groupHandles.delete(id)
        }
      },
      ...params,
    })
  }

  function buildLayoutItems(nodes: SFormSchemaNode[]): SFormLayoutItem[] {
    return nodes.map((node) => {
      const id = resolveNodeId(node)
      return {
        field: isGroupSchemaNode(node) ? id : node.field,
        layoutConfig: node.layoutConfig,
        render(): VNodeChild {
          if (config.isHidden(node)) {
            return null
          }
          if (isGroupSchemaNode(node)) {
            return renderGroup(node, id)
          }
          return h(FieldRenderer, { item: node })
        },
        visible: !config.isHidden(node),
      }
    })
  }

  function revealField(field: string): void {
    const handled = executeRevealChain({
      chain: ancestorGroups.value.get(field) ?? [],
      field,
      getGroupHandle: (groupId) => groupHandles.get(groupId),
      getRootHandle: () => layoutRef.value,
    })
    if (!handled) {
      void nextTick(() => {
        scrollFieldIntoView(config.getFormElement(), field)
      })
    }
  }

  function revealFirstErrorField(result: SFormValidateResult): void {
    for (const [field, messages] of Object.entries(result.fields)) {
      if (messages.errorMessages.length > 0) {
        revealField(field)
        return
      }
    }
  }

  return {
    layoutItems,
    layoutRef,
    revealField,
    revealFirstErrorField,
    rootLayout,
  }
}
