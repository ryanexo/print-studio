import { nextTick } from 'vue'

import type { EditorContext } from '../context/editor-context'
import type { GuideTarget, GuideTargetContext } from './guide-registry'

function query(root: HTMLElement, selector: string): HTMLElement | null {
  const container = root.closest<HTMLElement>('[data-print-studio]') ?? root
  return container.querySelector<HTMLElement>(selector)
}

function visible(element: Element | null): Element | null {
  if (
    !element ||
    element.getClientRects().length === 0 ||
    getComputedStyle(element).visibility === 'hidden'
  ) {
    return null
  }
  return element
}

function activeDialog(context: GuideTargetContext): HTMLElement | null {
  const container =
    context.editor.root?.() ??
    context.root.closest<HTMLElement>('[data-print-studio]') ??
    context.root.ownerDocument
  const dialogs = [
    ...container.querySelectorAll<HTMLElement>(
      '[data-dialog-host][data-dialog-active="true"] [data-dialog-panel]',
    ),
  ]
  return dialogs.filter((dialog) => visible(dialog)).at(-1) ?? null
}

function dialogQuery(
  context: GuideTargetContext,
  selector: string,
): HTMLElement | null {
  const elements = activeDialog(context)?.querySelectorAll(selector) ?? []
  return (
    [...elements].find((element): element is HTMLElement => {
      return element instanceof HTMLElement && Boolean(visible(element))
    }) ?? null
  )
}

function textQuery(
  elements: Iterable<HTMLElement>,
  text: string | undefined,
): HTMLElement | null {
  for (const element of elements) {
    const content = element.textContent?.trim() ?? ''
    if (!text || content === text || content.startsWith(text)) {
      return element
    }
  }
  return null
}

function params(context: GuideTargetContext, key: string): string {
  return String(context.params[key] ?? '')
}

function ensurePanel(
  panelId: string,
  context: GuideTargetContext,
): Promise<boolean> {
  return Promise.resolve(context.editor.store().panel.ensureVisible(panelId))
}

function ensureTemplates(context: GuideTargetContext): Promise<boolean> {
  const panel = context.editor.store().panel
  if (panel.pagesView !== 'templates') {
    panel.setPagesView('templates')
  }
  return ensurePanel('pages', context)
}

function queryPage(context: GuideTargetContext): HTMLElement | null {
  const pageId = context.editor.store().scope.active.id
  return query(context.root, `[data-page-surface="${pageId}"]`)
}

function register(
  context: EditorContext,
  target: GuideTarget,
  disposers: (() => void)[],
): void {
  disposers.push(context.guides.register(target))
}

export function registerBuiltinGuideTargets(ctx: EditorContext): () => void {
  const disposers: (() => void)[] = []

  register(
    ctx,
    {
      getElement: (context) => {
        return dialogQuery(
          context,
          `[data-test-part="table-data-source"] label:has(input[value="dynamic"])`,
        )
      },
      id: 'dialog.dynamic-rows',
    },
    disposers,
  )
  register(
    ctx,
    {
      getElement: ({ root }) => query(root, '[data-tutorial="menu"]'),
      id: 'designer.menu',
      selector: '[data-tutorial="menu"]',
    },
    disposers,
  )
  register(
    ctx,
    {
      getElement: ({ root }) => query(root, '[data-tutorial="canvas"]'),
      id: 'designer.canvas',
      selector: '[data-tutorial="canvas"]',
    },
    disposers,
  )
  register(
    ctx,
    {
      getElement: ({ params, root }) => {
        const type = String(params.type ?? '')
        return query(root, `[data-tutorial="tool-element:${type}"]`)
      },
      id: 'toolbar.element-tool',
      selector: '[data-tutorial="tool-element:${type}"]',
    },
    disposers,
  )
  register(
    ctx,
    {
      getElement: ({ params, root }) => {
        const id = String(params.id ?? '')
        return query(root, `[data-element-id="${id}"]`)
      },
      id: 'canvas.element',
      selector: '[data-element-id="${id}"]',
    },
    disposers,
  )
  register(
    ctx,
    {
      getElement: queryPage,
      id: 'canvas.page',
      selector: '[data-page-surface="active"]',
    },
    disposers,
  )
  register(
    ctx,
    {
      ensureMounted: ensureTemplates,
      ensureVisible: ensureTemplates,
      getElement: ({ editor, params, root }) => {
        const requestedId = params.id ? String(params.id) : undefined
        const templates = editor.store().template.list.filter((entry) => {
          return !entry.builtin
        })
        let id: string | undefined
        if (requestedId) {
          id = templates.find((entry) => entry.id === requestedId)?.id
        }
        if (!id && templates.length === 1) {
          id = templates[0]?.id
        }
        if (!id) {
          return null
        }
        return query(root, `[data-template-id="${id}"]`)
      },
      id: 'template.row',
      selector: '[data-template-id="${id}"]',
    },
    disposers,
  )
  register(
    ctx,
    {
      ensureMounted: (context) => ensurePanel('pages', context),
      ensureVisible: (context) => ensurePanel('pages', context),
      getElement: ({ root }) => query(root, '[data-pages-tab="templates"]'),
      id: 'pages.templates-tab',
      selector: '[data-pages-tab="templates"]',
    },
    disposers,
  )
  register(
    ctx,
    {
      ensureMounted: ensureTemplates,
      ensureVisible: ensureTemplates,
      getElement: ({ root }) => query(root, '[data-tutorial="new-template"]'),
      id: 'pages.new-template',
      selector: '[data-tutorial="new-template"]',
      waitForElement: async (context) => {
        await nextTick()
        return query(context.root, '[data-tutorial="new-template"]')
      },
    },
    disposers,
  )
  register(
    ctx,
    {
      getElement: ({ params, root }) => {
        const name = String(params.name ?? '')
        return query(root, `[data-tutorial-control="${name}"]`)
      },
      id: 'template.control',
      selector: '[data-tutorial-control="${name}"]',
    },
    disposers,
  )
  register(
    ctx,
    {
      getElement: ({ params, root }) => {
        const name = String(params.name ?? '')
        return query(root, `[data-tutorial-control="${name}"] input`)
      },
      id: 'template.control-input',
      selector: '[data-tutorial-control="${name}"] input',
    },
    disposers,
  )
  register(
    ctx,
    {
      getElement: ({ params, root }) => {
        const text = params.text ? String(params.text) : undefined
        return textQuery(
          root.querySelectorAll<HTMLElement>('[data-menu-label]'),
          text,
        )
      },
      id: 'menu.item',
      selector: '[data-menu-label]',
    },
    disposers,
  )
  register(
    ctx,
    {
      getElement: ({ editor, params, root }) => {
        const id = String(params.id ?? '')
        const container =
          editor.root?.() ??
          root.closest<HTMLElement>('[data-print-studio]') ??
          root.ownerDocument
        return container.querySelector<HTMLElement>(`[data-command="${id}"]`)
      },
      id: 'command',
      selector: '[data-command="${id}"]',
    },
    disposers,
  )
  register(
    ctx,
    {
      getElement: (context) => activeDialog(context),
      id: 'dialog.root',
      selector: '$dialog',
    },
    disposers,
  )
  register(
    ctx,
    {
      getElement: (context) => {
        return dialogQuery(
          context,
          `[data-sform-field="${params(context, 'key')}"]`,
        )
      },
      id: 'dialog.field',
      selector: '$dialog [data-sform-field="${key}"]',
    },
    disposers,
  )
  register(
    ctx,
    {
      getElement: (context) => {
        return dialogQuery(
          context,
          `[data-inspector-key="${params(context, 'key')}"]`,
        )
      },
      id: 'dialog.inspector',
      selector: '$dialog [data-inspector-key="${key}"]',
    },
    disposers,
  )
  register(
    ctx,
    {
      getElement: (context) => {
        return textQuery(
          activeDialog(context)?.querySelectorAll<HTMLElement>(
            '[data-settings-group]',
          ) ?? [],
          params(context, 'text'),
        )
      },
      id: 'dialog.settings-group',
      selector: '$dialog [data-settings-group]',
    },
    disposers,
  )
  register(
    ctx,
    {
      getElement: (context) => {
        return textQuery(
          activeDialog(context)?.querySelectorAll<HTMLElement>(
            '[data-settings-section]',
          ) ?? [],
          params(context, 'text'),
        )
      },
      id: 'dialog.settings-section',
      selector: '$dialog [data-settings-section]',
    },
    disposers,
  )
  register(
    ctx,
    {
      getElement: (context) => {
        return textQuery(
          activeDialog(context)?.querySelectorAll<HTMLElement>(
            '[data-dialog-tab]',
          ) ?? [],
          params(context, 'text'),
        )
      },
      id: 'dialog.tab',
      selector: '$dialog [data-dialog-tab]',
    },
    disposers,
  )
  register(
    ctx,
    {
      getElement: (context) => dialogQuery(context, '[data-dialog-close]'),
      id: 'dialog.close',
      selector: '$dialog [data-dialog-close]',
    },
    disposers,
  )
  register(
    ctx,
    {
      getElement: (context) => {
        return textQuery(
          activeDialog(context)?.querySelectorAll<HTMLElement>('button') ?? [],
          params(context, 'text'),
        )
      },
      id: 'dialog.button',
      selector: '$dialog button',
    },
    disposers,
  )
  register(
    ctx,
    {
      getElement: (context) => {
        return textQuery(
          activeDialog(context)?.querySelectorAll<HTMLElement>(
            '[data-dialog-action], [data-dialog-footer] button',
          ) ?? [],
          params(context, 'text'),
        )
      },
      id: 'dialog.footer-button',
      selector: '$dialog [data-dialog-action], [data-dialog-footer] button',
    },
    disposers,
  )
  register(
    ctx,
    {
      getElement: (context) =>
        dialogQuery(context, '[data-dialog-action="confirm"]'),
      id: 'dialog.footer-primary',
      selector: '$dialog [data-dialog-action="confirm"]',
    },
    disposers,
  )
  register(
    ctx,
    {
      getElement: (context) => {
        return dialogQuery(context, `#${params(context, 'id')}`)
      },
      id: 'dialog.id',
      selector: '$dialog #${id}',
    },
    disposers,
  )
  register(
    ctx,
    {
      getElement: (context) => dialogQuery(context, `textarea`),
      id: 'dialog.textarea',
      selector: '$dialog textarea',
    },
    disposers,
  )
  register(
    ctx,
    {
      getElement: (context) => {
        return dialogQuery(
          context,
          `[data-sform-field="${params(context, 'key')}"] input`,
        )
      },
      id: 'dialog.select-field',
      selector: '$dialog [data-sform-field="${key}"] input',
    },
    disposers,
  )
  register(
    ctx,
    {
      getElement: (context) => {
        return dialogQuery(
          context,
          `[data-sform-field="${params(context, 'key')}"] input`,
        )
      },
      id: 'dialog.select-field-input',
      selector: '$dialog [data-sform-field="${key}"] input',
    },
    disposers,
  )
  register(
    ctx,
    {
      getElement: (context) => {
        return textQuery(
          context.root.ownerDocument.querySelectorAll<HTMLElement>(
            '[data-select-option]',
          ),
          params(context, 'text'),
        )
      },
      id: 'select.option',
      selector: '[data-select-option]',
    },
    disposers,
  )
  register(
    ctx,
    {
      getElement: (context) => {
        return dialogQuery(
          context,
          `[data-header-row="${params(context, 'row')}"][data-header-col="${params(context, 'col')}"]`,
        )
      },
      id: 'dialog.header-cell',
      selector: '$dialog [data-header-row="${row}"][data-header-col="${col}"]',
    },
    disposers,
  )
  register(
    ctx,
    {
      getElement: (context) => dialogQuery(context, '[data-table-structure]'),
      id: 'dialog.table-structure',
      selector: '$dialog [data-table-structure]',
    },
    disposers,
  )
  register(
    ctx,
    {
      getElement: (context) => {
        const index = Number(params(context, 'index')) + 1
        return dialogQuery(context, `[data-table-column-button="${index - 1}"]`)
      },
      id: 'dialog.column-button',
      selector: '$dialog [data-table-column-button="${index}"]',
    },
    disposers,
  )
  for (const part of ['open-column', 'subpage-back']) {
    const selector = `[data-part="${part}"]`
    register(
      ctx,
      {
        getElement: (context) => dialogQuery(context, selector),
        id: `dialog.${part}`,
        selector: `$dialog ${selector}`,
      },
      disposers,
    )
  }
  register(
    ctx,
    {
      getElement: (context) =>
        dialogQuery(context, '[data-part="column-binding"] input'),
      id: 'dialog.field-table-input',
      selector: '$dialog [data-part="column-binding"] input',
    },
    disposers,
  )
  register(
    ctx,
    {
      getElement: (context) => {
        return dialogQuery(
          context,
          `button[title="${params(context, 'title')}"]`,
        )
      },
      id: 'dialog.collection',
      selector: '$dialog button[title="${title}"]',
    },
    disposers,
  )

  return () => {
    for (const dispose of disposers.reverse()) {
      dispose()
    }
  }
}
