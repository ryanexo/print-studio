import type { ElementDefinition } from '@/core/element-registry'
import type { ElementNode } from '@/core/types'

import { trans } from '@/locales/runtime'

import type {
  TutorialDefinition,
  TutorialOperation,
  TutorialTarget,
} from './types'

import { tutorialCourseLabel } from './builtins'

export function buildTutorialOperations(
  course: TutorialDefinition,
  definition?: ElementDefinition,
): TutorialOperation[] {
  const operations: TutorialOperation[] = []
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
      id: `operation-${operations.length}`,
      target,
      title,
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
    inspect(
      { selector: '[data-context-menu]' },
      trans('designer.tutorialPlayback.contextMenuHint'),
    )
  }

  function pageSettings(even = false): void {
    click({ selector: '[data-tutorial-control="template-settings"]' })
    inspect(dialog(), trans('designer.tutorialPlayback.pageSettingsHint'))
    field('width', course.width, 'designer.pageDialog.widthLabel')
    field('height', course.height, 'designer.pageDialog.heightLabel')
    field('marginTop', 30, 'designer.pageDialog.marginTopLabel')
    field('marginBottom', 18, 'designer.pageDialog.marginBottomLabel')
    field('marginLeft', even ? 12 : 18, 'designer.pageDialog.marginLeftLabel')
    field('marginRight', even ? 18 : 12, 'designer.pageDialog.marginRightLabel')
    click(dialog('#apply'), trans('designer.tutorialPlayback.confirmHint'))
  }

  function textElement(
    id: string,
    node: Partial<ElementNode>,
    content: string,
    fontSize = 10,
  ): void {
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
      },
    )
    click(
      { selector: '[data-tutorial="tool-select"]' },
      trans('designer.tutorialPlayback.selectionToolHint'),
    )
    add(
      'command',
      { selector: `[data-element-id="${id}"]` },
      trans('designer.tutorialPlayback.selectTitle'),
      trans('designer.tutorialPlayback.selectElementHint'),
      { args: () => [[id]], command: 'selection.set' },
    )
    context(
      { selector: `[data-element-id="${id}"]` },
      trans('designer.tutorialPlayback.elementMenuHint'),
    )
    click(commandTarget('element.openSettings'))
    inspect(dialog(), trans('designer.tutorialPlayback.elementSettingsHint'))
    field('name', content, 'designer.elementDialog.nameLabel')
    for (const key of ['x', 'y', 'width', 'height'] as const) {
      inspect(
        dialog(`[data-inspector-key="${key}"]`),
        trans('designer.tutorialPlayback.geometryHint', {
          field: key,
          setting: drawing[key],
        }),
      )
    }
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
    if (id === 'tutorial-title-odd' && definition?.inspectorSections) {
      for (const section of definition.inspectorSections) {
        tab(section.tab ?? section.title)
        for (const setting of section.fields) {
          inspect(
            dialog(`[data-inspector-key="${setting.key}"]`),
            trans('designer.tutorialPlayback.inspectorSettingHint', {
              detail: setting.help ?? '',
              field: setting.label,
            }),
          )
        }
      }
    }
    closeDialog()
  }

  inspect(
    { selector: '[data-tutorial="menu"]' },
    trans('designer.tutorialPlayback.welcomeHint'),
  )
  click(menu('page'), trans('designer.tutorialPlayback.pageMenuHint'))
  click(commandTarget('file.pageSetup'))
  inspect(dialog(), trans('designer.tutorialPlayback.pageSettingsHint'))
  field('name', label('title'), 'designer.pageDialog.nameLabel')
  inspect(
    dialog('[data-sform-field="preset"]'),
    trans('designer.tutorialPlayback.paperPresetHint'),
  )
  field('width', course.width, 'designer.pageDialog.widthLabel')
  field('height', course.height, 'designer.pageDialog.heightLabel')
  inspect(
    dialog('[data-sform-field="background"]'),
    trans('designer.tutorialPlayback.pageBackgroundHint'),
  )
  for (const [side, value] of [
    ['Top', 30],
    ['Right', 12],
    ['Bottom', 18],
    ['Left', 18],
  ] as const) {
    field(`margin${side}`, value, `designer.pageDialog.margin${side}Label`)
  }
  click(dialog('#apply'), trans('designer.tutorialPlayback.confirmHint'))
  context(
    { selector: '$pageRow' },
    trans('designer.tutorialPlayback.pageRowMenuHint'),
  )
  click(commandTarget('file.pageSetup'))
  inspect(dialog(), trans('designer.tutorialPlayback.reviewLayoutHint'))
  closeDialog()
  context(
    { selector: '$page' },
    trans('designer.tutorialPlayback.pageSurfaceMenuHint'),
  )
  click(commandTarget('file.pageSetup'))
  closeDialog()
  context(
    { selector: '[data-tutorial-control="canvas-background"]' },
    trans('designer.tutorialPlayback.canvasMenuHint'),
  )
  click(commandTarget('canvas.background.default'))
  click(menu('page'))
  click(commandTarget('page.add'))
  inspect(dialog(), trans('designer.tutorialPlayback.addPageHint'))
  closeDialog()

  click(
    { selector: '[data-tutorial="new-template"]' },
    trans('designer.tutorialPlayback.newTemplateHint'),
  )
  context(
    { selector: '$templateRow' },
    trans('designer.tutorialPlayback.templateMenuHint'),
  )
  click(commandTarget('template.enterEdit'))
  input(
    { selector: '[data-tutorial-control="template-name"] input' },
    label('templateName'),
    trans('designer.templateBanner.nameLabel'),
  )
  inspect(
    { selector: '[data-tutorial-control="facing-pages"]' },
    trans('designer.tutorialPlayback.facingHint'),
  )
  click({ selector: '[data-tutorial-control="facing-pages"]' })
  pageSettings()
  textElement(
    'tutorial-title-odd',
    { height: 12, width: course.width - 30, x: 18, y: 9 },
    label('title'),
    20,
  )
  textElement(
    'tutorial-footer-odd',
    { height: 6, width: course.width - 30, x: 18, y: course.height - 13 },
    trans('designer.tutorial.documentFooter'),
    8,
  )
  add(
    'command',
    { selector: '$evenPage' },
    trans('designer.tutorialPlayback.switchPageTitle'),
    trans('designer.tutorialPlayback.evenPageHint'),
    { command: 'tutorial.activateEvenPage' },
  )
  pageSettings(true)
  textElement(
    'tutorial-title-even',
    { height: 12, width: course.width - 30, x: 12, y: 9 },
    label('title'),
    20,
  )
  textElement(
    'tutorial-footer-even',
    { height: 6, width: course.width - 30, x: 12, y: course.height - 13 },
    trans('designer.tutorial.documentFooter'),
    8,
  )
  click({ selector: '[data-tutorial-control="template-done"]' })
  context(
    { selector: '$templateRow' },
    trans('designer.tutorialPlayback.templateMenuHint'),
  )
  click(commandTarget('template.applyRange'))
  inspect(dialog(), trans('designer.tutorialPlayback.applyTemplateHint'))
  field('startPage', 1, 'designer.applyTemplateDialog.startPageLabel')
  field('endPage', 1, 'designer.applyTemplateDialog.endPageLabel')
  click(dialog('#apply'))

  click(menu('data'))
  click(commandTarget('data.manage'))
  click({
    selector: '$dialog button',
    text: trans('designer.dataSourceDialog.createSourceButton'),
  })
  field('key', 'bill', 'designer.dataSourceDialog.keyLabel')
  field('label', label('title'), 'designer.dataSourceDialog.nameLabel')
  field(
    'description',
    trans('designer.tutorialPlayback.sourceDescription'),
    'designer.dataSourceDialog.descriptionLabel',
  )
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
  inspect(dialog(), trans('designer.tutorialPlayback.replaceSchemaHint'))
  click(dialog('.t-dialog__footer .t-button--theme-primary'))
  tab(trans('designer.dataSourceDialog.schemaTab'))
  inspect(dialog(), trans('designer.tutorialPlayback.schemaHint'))
  tab(trans('designer.dataSourceDialog.previewTab'))
  inspect(dialog(), trans('designer.tutorialPlayback.dataPreviewHint'))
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
  textElement(
    'tutorial-partner',
    { y: 41 },
    `${label('partnerLabel')}：{{ bill.partner }}`,
  )
  textElement('tutorial-columns', { y: 50 }, label('columns'))
  const width = course.width - 36
  const columns = [
    {
      content: '{{ name }}',
      id: 'tutorial-item-name',
      width: width * 0.5,
      x: 18,
    },
    {
      content: '{{ quantity }}',
      id: 'tutorial-item-quantity',
      width: width * 0.2,
      x: 18 + width * 0.5,
    },
    {
      content: '{{ amount | currency }}',
      id: 'tutorial-item-amount',
      width: width * 0.3,
      x: 18 + width * 0.7,
    },
  ]
  for (const column of columns) {
    textElement(
      column.id,
      { width: column.width, x: column.x, y: 60 },
      column.content,
    )
  }
  for (const [index, column] of columns.entries()) {
    add(
      'command',
      { selector: `[data-element-id="${column.id}"]` },
      trans('designer.tutorialPlayback.selectTitle'),
      trans('designer.tutorialPlayback.multiSelectHint'),
      {
        args: () => [columns.slice(0, index + 1).map((entry) => entry.id)],
        command: 'selection.set',
      },
    )
  }
  context(
    { selector: '[data-element-id="tutorial-item-name"]' },
    trans('designer.tutorialPlayback.repeatMenuHint'),
  )
  click(commandTarget('data.createRepeat'))
  inspect(dialog(), trans('designer.tutorialPlayback.repeatSettingsHint'))
  field('name', label('detailsName'), 'designer.repeatDialog.nameLabel')
  click(dialog('[data-sform-field="collection"] button'))
  click(
    { selector: '$dialog button[title="bill.items"]' },
    trans('designer.tutorialPlayback.collectionHint'),
  )
  click(dialog('#replace'))
  inspect(
    dialog('[data-sform-field="direction"]'),
    trans('designer.tutorialPlayback.repeatDirectionHint'),
  )
  option(
    dialog('[data-sform-field="direction"] .t-select'),
    trans('designer.repeatDialog.gridLayoutOption'),
  )
  inspect(
    dialog('[data-sform-field="columns"]'),
    trans('designer.repeatDialog.columnsHint'),
  )
  inspect(
    dialog('[data-sform-field="gapX"]'),
    trans('designer.tutorialPlayback.gridGapHint'),
  )
  option(
    dialog('[data-sform-field="direction"] .t-select'),
    trans('designer.repeatDialog.verticalLayoutOption'),
  )
  inspect(
    dialog('[data-sform-field="positionMode"]'),
    trans('designer.tutorialPlayback.repeatPositionHint'),
  )
  option(
    dialog('[data-sform-field="positionMode"] .t-select'),
    trans('designer.repeatDialog.flowPositionOption'),
  )
  field('gapY', 2, 'designer.repeatDialog.verticalGapLabel')
  click(dialog('#confirm'))
  textElement(
    'tutorial-total',
    { y: 73 },
    trans('designer.tutorial.documentTotal', {
      amount: '{{ bill.total | currency }}',
    }),
  )
  textElement('tutorial-signature', { y: 84 }, label('signature'))
  for (const [index, id] of [
    'tutorial-total',
    'tutorial-signature',
  ].entries()) {
    add(
      'command',
      { selector: `[data-element-id="${id}"]` },
      trans('designer.tutorialPlayback.selectTitle'),
      trans('designer.tutorialPlayback.followSelectHint'),
      {
        args: () => [
          ['tutorial-total', 'tutorial-signature'].slice(0, index + 1),
        ],
        command: 'selection.set',
      },
    )
  }
  context(
    { selector: '[data-element-id="tutorial-total"]' },
    trans('designer.tutorialPlayback.followMenuHint'),
  )
  click(commandTarget('data.createFollow'))
  inspect(dialog(), trans('designer.tutorialPlayback.followSettingsHint'))
  field(
    'name',
    trans('designer.tutorial.documentSummary'),
    'designer.followBlock.nameLabel',
  )
  option(
    dialog('[data-sform-field="target"] .t-select'),
    `${trans('designer.followBlock.repeatTarget')} · ${label('detailsName')}`,
  )
  field('gap', 5, 'designer.followBlock.gapLabel')
  click(dialog('#confirm'))
  context(
    { selector: '[data-layer-id="tutorial-signature"]' },
    trans('designer.tutorialPlayback.layerMenuHint'),
  )
  click(commandTarget('element.openSettings'))
  inspect(dialog(), trans('designer.tutorialPlayback.layerSettingsHint'))
  closeDialog()

  click(menu('view'))
  click(commandTarget('view.newGuide'))
  inspect(dialog(), trans('designer.tutorialPlayback.guideSettingsHint'))
  field('position', 30, 'designer.guideDialog.positionLabel')
  click(dialog('.t-dialog__footer .t-button--theme-primary'))
  context(
    { selector: '[data-guide-id]' },
    trans('designer.tutorialPlayback.guideMenuHint'),
  )
  click(commandTarget('guide.edit'))
  inspect(dialog(), trans('designer.tutorialPlayback.guideSettingsHint'))
  closeDialog()
  click(menu('page'))
  click(commandTarget('page.add'))
  field('name', label('attachmentTitle'), 'designer.pageDialog.nameLabel')
  inspect(dialog(), trans('designer.tutorialPlayback.inheritedLayoutHint'))
  click(dialog('#apply'))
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
    'tutorial-attachment-number',
    { y: 49 },
    trans('designer.tutorial.documentNumber', {
      date: '{{ bill.date }}',
      number: '{{ bill.number }}',
    }),
  )
  textElement(
    'tutorial-attachment-body',
    { height: 40, y: 61 },
    label('attachmentBody'),
  )
  textElement('tutorial-attachment-signature', { y: 105 }, label('signature'))
  click(menu('data'))
  click(commandTarget('data.manageRepeatGroups'))
  inspect(dialog(), trans('designer.tutorialPlayback.repeatManagerHint'))
  closeDialog()
  click(menu('layout'))
  click(commandTarget('data.manageFollowBlocks'))
  inspect(dialog(), trans('designer.tutorialPlayback.followManagerHint'))
  closeDialog()
  click(menu('file'))
  click(commandTarget('export.preview'))
  inspect(dialog(), trans('designer.tutorialPlayback.printPreviewHint'))
  closeDialog()
  inspect(
    { selector: '[data-tutorial="canvas"]' },
    trans('designer.tutorialPlayback.completeHint'),
  )
  return operations
}
