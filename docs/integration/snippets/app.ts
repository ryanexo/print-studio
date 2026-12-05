import {
  afterNextRender,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core'
import {
  actionKeys,
  actions,
  errorMessage,
  mountOrderPrinting,
} from '../order-printing'

@Component({
  selector: 'app-root',
  template: `
    <h1>生产订单打印</h1>
    @for (action of actionKeys; track action) {
      <button
        type="button"
        [disabled]="!printing()"
        (click)="printing()?.run(action)"
      >
        {{ actions[action] }}
      </button>
    }
    <p role="status">{{ status() }}</p>
    <div #designer style="height: 80vh"></div>
  `,
})
export class App {
  protected readonly actionKeys = actionKeys
  protected readonly actions = actions
  protected readonly status = signal('正在加载模板…')
  protected readonly printing = signal<
    Awaited<ReturnType<typeof mountOrderPrinting>> | undefined
  >(undefined)
  private readonly container =
    viewChild.required<ElementRef<HTMLDivElement>>('designer')

  constructor() {
    const controller = new AbortController()
    const { signal } = controller
    inject(DestroyRef).onDestroy(() => controller.abort())
    const report = (message: string) => {
      if (!signal.aborted) this.status.set(message)
    }
    afterNextRender(() => {
      void mountOrderPrinting(this.container().nativeElement, signal, report)
        .then((output) => {
          if (!signal.aborted) this.printing.set(output)
        })
        .catch((error: unknown) => report(errorMessage(error)))
    })
  }
}
