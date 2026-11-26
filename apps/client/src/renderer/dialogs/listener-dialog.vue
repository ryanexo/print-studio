<script setup lang="ts">
import type { SFormSchema, SFormValues } from '@printstack/print-studio/ui'

import { computed, onBeforeUnmount, ref, useTemplateRef } from 'vue'

import type { ListenerAddress } from '@/shared/contracts'

import { trans } from '@/renderer/locales/runtime'
import { ClientForm, ClientHint } from '@/renderer/ui'
import { useInteraction } from '@/renderer/workspace/interaction'
import {
  isListenAddress,
  parseListenPort,
} from '@/shared/connection-validation'

import ClientDialog from './client-dialog.vue'

/** 校验并编辑一个监听端点，不直接提交连接配置。 */
const props = defineProps<{ address: ListenerAddress }>()
const emit = defineEmits<{ cancel: []; confirm: [address: ListenerAddress] }>()
const form = useTemplateRef('form')
const values = ref<SFormValues>({
  host: props.address.host,
  port: String(props.address.port),
})
const testing = ref(false)
const validating = ref(false)
const { message } = useInteraction()
let revision = 0
onBeforeUnmount(() => revision++)
const schema = computed<SFormSchema>(() => [
  {
    field: 'host',
    label: trans('client.configuration.listenAddress'),
    props: { onEnter: confirm, placeholder: '127.0.0.1 / ::1' },
    rules: [
      {
        message: trans('client.configuration.invalidAddress'),
        validator: (value: unknown) =>
          isListenAddress(String(value ?? '').trim()),
      },
    ],
    type: 'input',
  },
  {
    field: 'port',
    label: trans('client.configuration.port'),
    props: { onEnter: confirm, placeholder: '1–65535' },
    rules: [
      {
        message: trans('client.configuration.invalidPort'),
        validator: (value: unknown) =>
          parseListenPort(String(value ?? '')) !== undefined,
      },
    ],
    type: 'input',
  },
])

/** 输入改变后，丢弃先前端点的测试反馈。 */
function update(next: SFormValues): void {
  values.value = next
  revision++
}

/** 测试和确认共用 SForm 校验，等待期间不提交过期输入。 */
async function validatedAddress(): Promise<ListenerAddress | undefined> {
  if (validating.value) {
    return
  }
  const version = revision
  validating.value = true
  try {
    if (!(await form.value?.validate()) || version !== revision) {
      return
    }
    const host = String(values.value.host ?? '').trim()
    const port = parseListenPort(String(values.value.port ?? ''))
    if (port !== undefined && isListenAddress(host)) {
      return { host, port }
    }
  } finally {
    validating.value = false
  }
}

/** 地址和端口均有效时才关闭弹层并返回端点。 */
async function confirm(): Promise<void> {
  const address = await validatedAddress()
  if (address) {
    emit('confirm', address)
  }
}

/** 探测当前填写的端点，不保存配置，也不重启现有监听。 */
async function test(): Promise<void> {
  if (testing.value) {
    return
  }
  const address = await validatedAddress()
  if (!address) {
    return
  }
  const version = revision
  testing.value = true
  try {
    const available = await window.desktop
      .testListener(address)
      .catch(() => false)
    if (version === revision) {
      await message[available ? 'success' : 'error'](
        trans(
          available
            ? 'client.configuration.endpointAvailable'
            : 'client.configuration.endpointUnavailable',
        ),
      )
    }
  } finally {
    testing.value = false
  }
}
</script>

<template>
  <client-dialog
    :actions="[
      {
        id: 'test',
        text: trans(
          testing
            ? 'client.configuration.testingListener'
            : 'client.configuration.testEndpoint',
        ),
        variant: 'outline',
        disabled: testing || validating,
      },
    ]"
    :cancel-label="trans('client.selection.cancel')"
    :confirm-disabled="validating"
    :confirm-label="trans('client.configuration.confirmEndpoint')"
    :title="trans('client.configuration.editListener')"
    @action="test"
    @cancel="emit('cancel')"
    @confirm="confirm"
  >
    <client-form
      ref="form"
      :layout="{ type: 'grid', cols: 2, gap: 12 }"
      :model-value="values"
      :schema="schema"
      @update:model-value="update"
    />
    <client-hint>
      {{ trans('client.configuration.endpointTestScope') }}
    </client-hint>
  </client-dialog>
</template>
