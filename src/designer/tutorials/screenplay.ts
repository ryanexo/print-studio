import type { ElementDefinition } from '@/core/element-registry'
import type { ElementNode } from '@/core/types'

import { trans } from '@/locales/runtime'

import type {
  TutorialDefinition,
  TutorialOperation,
  TutorialTarget,
} from './types'

import {
  TUTORIAL_TABLE_ID,
  tutorialCourseLabel,
  tutorialTableColumns,
} from './builtins'

export function buildTutorialOperations(
  course: TutorialDefinition,
  definition?: ElementDefinition,
): TutorialOperation[] {
  const operations: TutorialOperation[] = []
  let group = 0
  let requires: TutorialOperation['requires']
  const defaultFontSize = definition?.createProps().fontSize
  const label = (key: string) => tutorialCourseLabel(course.id, key)
  const menu = (group: string): TutorialTarget => {
    return {
      selector: '[data-menu-label]',
      text: trans(`designer.types.${group}`),
    }
  }
  const commandTarget = (id: string): TutorialTarget => {
    return { selector: `[data-command="${id}"]` }
  }
  const dialog = (selector = ''): TutorialTarget => {
    return { selector: `$dialog ${selector}`.trim() }
  }

  /** 开启新的流程分组；每组必须从稳定状态（所有弹窗已关闭）开始 */
  function begin(): void {
    group += 1
  }

  function add(
    action: TutorialOperation['action'],
    target: TutorialTarget,
    title: string,
    body: string,
    extra: Partial<TutorialOperation> = {},
  ): void {
    operations.push({
      action,
      body,
      group,
      id: `operation-${operations.length}`,
      target,
      title,
      ...(requires ? { requires } : {}),
      ...extra,
    })
  }

  function click(
    target: TutorialTarget,
    explanation = trans('designer.tutorialPlayback.clickHint'),
  ): void {
    add(
      'click',
      target,
      trans('designer.tutorialPlayback.clickTitle'),
      explanation,
    )
  }

  function inspect(target: TutorialTarget, explanation: string): void {
    add(
      'inspect',
      target,
      trans('designer.tutorialPlayback.inspectTitle'),
      explanation,
    )
  }

  function input(target: TutorialTarget, value: unknown, field: string): void {
    add(
      'input',
      target,
      trans('designer.tutorialPlayback.inputTitle', { field }),
      trans('designer.tutorialPlayback.inputHint', {
        field,
        setting: String(value).slice(0, 140),
      }),
      { value: String(value) },
    )
  }

  function field(key: string, value: unknown, labelKey: string): void {
    input(
      dialog(
        `[data-sform-field="${key}"] input, [data-sform-field="${key}"] textarea`,
      ),
      value,
      trans(labelKey),
    )
  }

  function option(target: TutorialTarget, text: string): void {
    click(
      { ...target, selector: `${target.selector} input` },
      trans('designer.tutorialPlayback.selectHint', { setting: text }),
    )
    click(
      { selector: '.t-select-option', text },
      trans('designer.tutorialPlayback.optionHint', { setting: text }),
    )
  }

  function tab(text: string): void {
    click(
      { selector: '$dialog .t-tabs__nav-item', text },
      trans('designer.tutorialPlayback.tabHint', { tab: text }),
    )
  }

  function closeDialog(): void {
    click(
      dialog('.base-dialog__close'),
      trans('designer.tutorialPlayback.closeHint'),
    )
  }

  function context(target: TutorialTarget, explanation: string): void {
    add(
      'contextmenu',
      target,
      trans('designer.tutorialPlayback.rightClickTitle'),
      explanation,
    )
  }

  function textElement(
    id: string,
    node: Partial<ElementNode>,
    content: string,
    fontSize = 10,
  ): void {
    begin()
    const drawing = {
      height: node.height ?? 8,
      width: node.width ?? course.width - 36,
      x: node.x ?? 18,
      y: node.y ?? 33,
    }
    click(
      { selector: '[data-tutorial="tool-element:text"]' },
      trans('designer.tutorialPlayback.toolHint'),
    )
    add(
      'draw',
      { selector: '$page' },
      trans('designer.tutorialPlayback.drawTitle'),
      trans('designer.tutorialPlayback.drawHint'),
      {
        args: (ctx) => [
          'text',
          { ...drawing, id },
          ctx.store().scope.active.id,
        ],
        command: 'element.add',
        drawing,
        elementId: id,
      },
    )
    context(
      { selector: `[data-element-id="${id}"]` },
      trans('designer.tutorialPlayback.elementMenuHint'),
    )
    click(commandTarget('element.openSettings'))
    const contentSection = definition?.inspectorSections?.find((section) =>
      section.fields.some((entry) => entry.key === 'text'),
    )
    const typographySection = definition?.inspectorSections?.find((section) =>
      section.fields.some((entry) => entry.key === 'fontSize'),
    )
    tab(
      contentSection?.tab ??
        contentSection?.title ??
        trans('elements.textElement.textSection'),
    )
    input(
      dialog('[data-inspector-key="text"] textarea'),
      content,
      trans('elements.textElement.contentLabel'),
    )

    if (fontSize !== defaultFontSize) {
      tab(
        typographySection?.tab ??
          typographySection?.title ??
          trans('elements.textElement.fontFamilyLabel'),
      )
      input(
        dialog('[data-inspector-key="fontSize"] input'),
        fontSize,
        trans('elements.textElement.fontSizeLabel'),
      )
    }

    closeDialog()
  }

  function tableElement(): void {
    begin()
    const drawing = {
      height: 22,
      width: course.width - 36,
      x: 18,
      y: 50,
    }
    click(
      { selector: '[data-tutorial="tool-element:table"]' },
      trans('designer.tutorialPlayback.tableToolHint'),
    )
    add(
      'draw',
      { selector: '$page' },
      trans('designer.tutorialPlayback.drawTableTitle'),
      trans('designer.tutorialPlayback.tableDrawHint'),
      {
        args: (ctx) => [
          'table',
          { ...drawing, id: TUTORIAL_TABLE_ID, name: label('detailsName') },
          ctx.store().scope.active.id,
        ],
        command: 'element.add',
        drawing,
        elementId: TUTORIAL_TABLE_ID,
      },
    )
    context(
      { selector: `[data-element-id="${TUTORIAL_TABLE_ID}"]` },
      trans('designer.tutorialPlayback.elementMenuHint'),
    )
    click(commandTarget('element.openSettings'))
    tab(trans('elements.tableElement.dataTab'))
    click(
      dialog('[data-inspector-key="rows"] .inspector-field__binding button'),
      trans('designer.tutorialPlayback.tableDataTabHint'),
    )
    click(
      { selector: '$dialog button[title="bill.items"]' },
      trans('designer.tutorialPlayback.collectionHint'),
    )
    click(dialog('#replace'))
    tab(trans('elements.tableElement.columnsTab'))
    tutorialTableColumns.forEach((column, index) => {
      input(
        dialog(`[data-header-row="0"][data-header-col="${index}"] input`),
        label(column.key),
        trans('designer.tableStructure.headerCell', {
          column: index + 1,
          row: 1,
        }),
      )
      click(
        {
          selector: `$dialog .table-structure__column:nth-child(${index + 1}) .table-structure__column-button`,
        },
        trans('designer.tutorialPlayback.tableColumnSelectHint', {
          column: index + 1,
        }),
      )
      input(
        dialog('.field-table__entry-body input'),
        column.bind,
        trans('designer.fieldTable.bindingPlaceholder'),
      )
    })
    closeDialog()
  }

  begin()
  inspect(
    { selector: '[data-tutorial="menu"]' },
    trans('designer.tutorialPlayback.welcomeHint'),
  )
  begin()
  click(menu('page'), trans('designer.tutorialPlayback.pageMenuHint'))
  click(commandTarget('file.pageSetup'))
  field('name', label('title'), 'designer.pageDialog.nameLabel')
  field('width', course.width, 'designer.pageDialog.widthLabel')
  field('height', course.height, 'designer.pageDialog.heightLabel')
  for (const [side, value] of [
    ['Top', 30],
    ['Right', 12],
    ['Bottom', 18],
    ['Left', 18],
  ] as const) {
    field(`margin${side}`, value, `designer.pageDialog.margin${side}Label`)
  }
  click(dialog('#apply'), trans('designer.tutorialPlayback.confirmHint'))

  begin()
  click(
    { selector: '[data-tutorial="new-template"]' },
    trans('designer.tutorialPlayback.newTemplateHint'),
  )
  begin()
  context(
    { selector: '$templateRow' },
    trans('designer.tutorialPlayback.templateMenuHint'),
  )
  click(commandTarget('template.enterEdit'))
  for (const entry of operations.slice(-2)) {
    entry.provides = 'template-edit'
  }
  requires = 'template-edit'
  input(
    { selector: '[data-tutorial-control="template-name"] input' },
    label('templateName'),
    trans('designer.templateBanner.nameLabel'),
  )
  click({ selector: '[data-tutorial-control="facing-pages"]' })
  textElement(
    'tutorial-title-odd',
    { height: 12, width: course.width - 30, x: 18, y: 9 },
    label('title'),
    20,
  )
  begin()
  click({ selector: '[data-tutorial-control="template-done"]' })
  requires = undefined
  begin()
  context(
    { selector: '$templateRow' },
    trans('designer.tutorialPlayback.templateMenuHint'),
  )
  click(commandTarget('template.applyRange'))
  field('startPage', 1, 'designer.applyTemplateDialog.startPageLabel')
  field('endPage', 1, 'designer.applyTemplateDialog.endPageLabel')
  click(dialog('#apply'))

  begin()
  click(menu('data'))
  click(commandTarget('data.manage'))
  click({
    selector: '$dialog button',
    text: trans('designer.dataSourceDialog.createSourceButton'),
  })
  field('key', 'bill', 'designer.dataSourceDialog.keyLabel')
  field('label', label('title'), 'designer.dataSourceDialog.nameLabel')
  tab(trans('designer.dataSourceDialog.sampleTab'))
  const items = Array.from({ length: course.itemCount }, (_item, index) => {
    return {
      amount: (index + 1) * 10,
      name: `${label('itemName')} ${index + 1}`,
      quantity: index + 1,
    }
  })
  input(
    dialog('textarea'),
    JSON.stringify(
      {
        date: '2026-11-08',
        items,
        number: `${course.id.toUpperCase()}-001`,
        partner: label('samplePartner'),
        total: items.reduce((sum, item) => sum + item.amount, 0),
      },
      null,
      2,
    ),
    trans('designer.dataSourceDialog.sampleDataLabel'),
  )
  click(
    {
      selector: '$dialog button',
      text: trans('designer.dataSourceDialog.generateSchemaButton'),
    },
    trans('designer.tutorialPlayback.inferSchemaHint'),
  )
  click(dialog('.t-dialog__footer .t-button--theme-primary'))
  click(dialog('#save'))
  click(dialog('#close'))

  textElement(
    'tutorial-number',
    { y: 33 },
    trans('designer.tutorial.documentNumber', {
      date: '{{ bill.date }}',
      number: '{{ bill.number }}',
    }),
  )
  tableElement()
  textElement(
    'tutorial-total',
    { y: 77 },
    trans('designer.tutorial.documentTotal', {
      amount: '{{ bill.total | currency }}',
    }),
  )
  textElement('tutorial-signature', { y: 88 }, label('signature'))
  begin()
  add(
    'command',
    { selector: '[data-element-id="tutorial-total"]' },
    trans('designer.tutorialPlayback.selectTitle'),
    trans('designer.tutorialPlayback.followSelectHint'),
    {
      args: () => [['tutorial-total', 'tutorial-signature']],
      command: 'selection.set',
    },
  )
  context(
    { selector: '[data-element-id="tutorial-total"]' },
    trans('designer.tutorialPlayback.followMenuHint'),
  )
  click(commandTarget('data.createFollow'))
  field(
    'name',
    trans('designer.tutorial.documentSummary'),
    'designer.followBlock.nameLabel',
  )
  option(dialog('[data-sform-field="target"] .t-select'), label('detailsName'))
  field('gap', 5, 'designer.followBlock.gapLabel')
  click(dialog('#confirm'))
  begin()
  click(menu('page'))
  click(commandTarget('page.add'))
  field('name', label('attachmentTitle'), 'designer.pageDialog.nameLabel')
  click(dialog('#apply'))
  begin()
  context(
    { selector: '$templateRow' },
    trans('designer.tutorialPlayback.templateMenuHint'),
  )
  click(commandTarget('template.applyRange'))
  field('startPage', 2, 'designer.applyTemplateDialog.startPageLabel')
  field('endPage', 2, 'designer.applyTemplateDialog.endPageLabel')
  click(dialog('#apply'))
  textElement(
    'tutorial-attachment-title',
    { height: 12, y: 35 },
    label('attachmentTitle'),
    16,
  )
  textElement(
    'tutorial-attachment-body',
    { height: 40, y: 61 },
    label('attachmentBody'),
  )
  begin()
  click(menu('file'))
  click(commandTarget('export.preview'))
  inspect(dialog(), trans('designer.tutorialPlayback.printPreviewHint'))
  closeDialog()
  begin()
  inspect(
    { selector: '[data-tutorial="canvas"]' },
    trans('designer.tutorialPlayback.completeHint'),
  )
  return operations
}
