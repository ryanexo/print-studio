<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  ref,
  useId,
  useTemplateRef,
} from 'vue'

import type { ListenerAddress } from '../../shared/contracts'

import {
  isListenAddress,
  parseListenPort,
} from '../../shared/connection-validation'
import { ClientHint } from '../components'
import { vInputAttributes } from '../components/control-accessibility'
import { trans } from '../locales/runtime'
import { useInteraction } from '../services/interaction'
import ClientDialog from './client-dialog.vue'

/** 校验并编辑一个监听端点，不直接提交连接配置。 */
const props = defineProps<{ address: ListenerAddress }>()
const emit = defineEmits<{ cancel: []; confirm: [address: ListenerAddress] }>()
const values = ref<Record<keyof ListenerAddress, string>>({
  host: props.address.host,
  port: String(props.address.port),
})
const touched = ref({ host: false, port: false })
const host = computed(() => values.value.host.trim())
const port = computed(() => parseListenPort(values.value.port))
const hostInvalid = computed(() => !isListenAddress(host.value))
const testing = ref(false)
const fields = useTemplateRef<HTMLElement>('fields')
const id = useId()
const { message } = useInteraction()
let revision = 0
onBeforeUnmount(() => revision++)

/** 输入改变后，丢弃先前端点的测试反馈。 */
function update(field: keyof ListenerAddress, value: string): void {
  values.value[field] = value
  revision++
}

/** 测试和确认使用同一份草稿；有错误时保留输入并聚焦首个无效字段。 */
function validatedAddress(): ListenerAddress | undefined {
  if (!hostInvalid.value && port.value !== undefined) {
    return { host: host.value, port: port.value }
  }
  touched.value = { host: true, port: true }
  void nextTick(() => {
    fields.value
      ?.querySelector<HTMLInputElement>('[aria-invalid="true"]')
      ?.focus()
  })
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
    const available = await window.desktop.testListener(address)
    if (version === revision) {
      await message[available ? 'success' : 'error'](
        available
          ? trans('client.configuration.endpointAvailable')
          : trans('client.configuration.endpointUnavailable'),
      )
    }
  } catch (cause) {
    console.error('Listener endpoint probe failed', cause)
    if (version === revision) {
      await message.error(trans('client.configuration.endpointUnavailable'))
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
        text: testing
          ? trans('client.configuration.testingListener')
          : trans('client.configuration.testEndpoint'),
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
    <div class="@container">
      <div
        ref="fields"
        class="grid gap-client-gutter-m @min-[22rem]:grid-cols-2"
      >
        <div class="grid min-w-0 content-start gap-client-gutter-s">
          <label :for="`${id}-host`">
            {{ trans('client.configuration.listenAddress') }}
          </label>
          <t-input
            v-input-attributes="{
              id: `${id}-host`,
              'aria-invalid': touched.host && hostInvalid ? 'true' : undefined,
              'aria-describedby':
                touched.host && hostInvalid ? `${id}-host-error` : undefined,
            }"
            :status="touched.host && hostInvalid ? 'error' : 'default'"
            :value="values.host"
            placeholder="127.0.0.1 / ::1"
            @change="update('host', $event)"
            @blur="touched.host = true"
            @enter="confirm"
          />
          <p
            v-if="touched.host && hostInvalid"
            :id="`${id}-host-error`"
            class="m-0 text-client-body-sm text-danger"
          >
            {{ trans('client.configuration.invalidAddress') }}
          </p>
        </div>
        <div class="grid min-w-0 content-start gap-client-gutter-s">
          <label :for="`${id}-port`">
            {{ trans('client.configuration.port') }}
          </label>
          <t-input
            v-input-attributes="{
              id: `${id}-port`,
              'aria-invalid':
                touched.port && port === undefined ? 'true' : undefined,
              'aria-describedby':
                touched.port && port === undefined
                  ? `${id}-port-error`
                  : undefined,
            }"
            :status="touched.port && port === undefined ? 'error' : 'default'"
            :value="values.port"
            placeholder="1–65535"
            @change="update('port', $event)"
            @blur="touched.port = true"
            @enter="confirm"
          />
          <p
            v-if="touched.port && port === undefined"
            :id="`${id}-port-error`"
            class="m-0 text-client-body-sm text-danger"
          >
            {{ trans('client.configuration.invalidPort') }}
          </p>
        </div>
      </div>
    </div>
    <client-hint>
      {{ trans('client.configuration.endpointTestScope') }}
    </client-hint>
  </client-dialog>
</template>
