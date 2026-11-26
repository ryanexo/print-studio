<script setup lang="ts">
import type { SFormSchema, SFormValues } from '@printstack/print-studio/ui'

import { computed, onBeforeUnmount, ref } from 'vue'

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
const values = ref<SFormValues>({
  host: props.address.host,
  port: String(props.address.port),
})
const testing = ref(false)
const { message } = useInteraction()
let revision = 0
onBeforeUnmount(() => revision++)
const schema = computed<SFormSchema>(() => [
  {
    field: 'host',
    label: trans('client.configuration.listenAddress'),
    props: {
      onBlur: () => validateField('host'),
      onEnter: confirm,
      placeholder: '127.0.0.1 / ::1',
    },
    type: 'input',
  },
  {
    field: 'port',
    label: trans('client.configuration.port'),
    props: {
      onBlur: () => validateField('port'),
      onEnter: confirm,
      placeholder: '1–65535',
    },
    type: 'input',
  },
])

/** 输入改变后，丢弃先前端点的测试反馈。 */
function update(next: SFormValues): void {
  values.value = next
  revision++
}

/** 校验单个端点字段；无效时恢复打开弹层时的值。 */
function validateField(field: keyof ListenerAddress): boolean {
  const value = String(values.value[field] ?? '')
  const valid =
    field === 'host'
      ? isListenAddress(value.trim())
      : parseListenPort(value) !== undefined
  if (valid) {
    return true
  }
  update({ ...values.value, [field]: String(props.address[field]) })
  void message.error(
    trans(
      field === 'host'
        ? 'client.configuration.invalidAddress'
        : 'client.configuration.invalidPort',
    ),
  )
  return false
}

/** 测试和确认同样校验仍聚焦的字段，不应用无效输入。 */
function validatedAddress(): ListenerAddress | undefined {
  const hostValid = validateField('host')
  const portValid = validateField('port')
  const port = parseListenPort(String(values.value.port ?? ''))
  if (hostValid && portValid && port !== undefined) {
    return { host: String(values.value.host ?? '').trim(), port }
  }
}

/** 地址和端口均有效时才关闭弹层并返回端点。 */
function confirm(): void {
  const address = validatedAddress()
  if (address) {
    emit('confirm', address)
  }
}

/** 探测当前填写的端点，不保存配置，也不重启现有监听。 */
async function test(): Promise<void> {
  if (testing.value) {
    return
  }
  const address = validatedAddress()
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
        disabled: testing,
      },
    ]"
    :cancel-label="trans('client.selection.cancel')"
    :confirm-label="trans('client.configuration.confirmEndpoint')"
    :title="trans('client.configuration.editListener')"
    @action="test"
    @cancel="emit('cancel')"
    @confirm="confirm"
  >
    <client-form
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
