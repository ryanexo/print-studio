import type { PropType } from 'vue'

import { defineComponent, h, onBeforeUnmount, onMounted, ref } from 'vue'

import type { PrinterSelection } from '../shared/contracts'

import { trans } from './locales/runtime'

/** 显示网页发起的打印机选择，并将用户确认或取消交给工作区。 */
export const PrinterSelectionDialog = defineComponent({
  emits: {
    complete: (_name: null | string) => true,
    select: (_name: string) => true,
  },
  props: {
    request: { required: true, type: Object as PropType<PrinterSelection> },
    selectedName: { required: true, type: String },
  },
  setup(props, { emit }) {
    const dialog = ref<HTMLDialogElement>()

    function cancel(event: Event): void {
      event.preventDefault()
      emit('complete', null)
    }

    onMounted(() => dialog.value?.showModal())
    onBeforeUnmount(() => dialog.value?.close())

    return () =>
      h(
        'dialog',
        {
          'aria-labelledby': 'printer-selection-title',
          class: 'client__modal',
          onCancel: cancel,
          ref: dialog,
        },
        [
          h(
            'h2',
            { id: 'printer-selection-title' },
            trans('client.selection.title'),
          ),
          h(
            'p',
            trans('client.selection.origin', { origin: props.request.origin }),
          ),
          props.request.account
            ? h(
                'p',
                trans('client.selection.account', {
                  account: props.request.account,
                }),
              )
            : null,
          h('label', { class: 'client__field' }, [
            trans('client.printers.printer'),
            h(
              'select',
              {
                autofocus: true,
                onChange: (event: Event) => {
                  if (event.target instanceof HTMLSelectElement) {
                    emit('select', event.target.value)
                  }
                },
                value: props.selectedName,
              },
              [
                h('option', { value: '' }, trans('client.printers.select')),
                ...props.request.printers.map((printer) =>
                  h(
                    'option',
                    { value: printer.name },
                    printer.displayName || printer.name,
                  ),
                ),
              ],
            ),
          ]),
          props.request.printers.length
            ? null
            : h(
                'p',
                { class: 'client__muted' },
                trans('client.selection.empty'),
              ),
          h('div', { class: 'client__modal-actions' }, [
            h(
              'button',
              { onClick: () => emit('complete', null) },
              trans('client.selection.cancel'),
            ),
            h(
              'button',
              {
                disabled: !props.selectedName,
                onClick: () => emit('complete', props.selectedName),
              },
              trans('client.selection.confirm'),
            ),
          ]),
        ],
      )
  },
})
