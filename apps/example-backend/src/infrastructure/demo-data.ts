import type {
  ProductionOrder,
  TemplateComponent,
} from '@printstack/example-contracts'

export const sampleOrders: ProductionOrder[] = [
  {
    completedQty: 228,
    defectQty: 3,
    id: 'order-1001',
    operator: '张伟',
    orderNo: 'MO-20261120-001',
    plannedQty: 240,
    productionLine: 'CNC-03',
    productName: '伺服电机外壳',
    qrText: 'report://MO-20261120-001?record=1001',
    reportDate: '2026-11-20 09:20',
    status: '已报工',
    workshop: '一车间',
  },
  {
    completedQty: 180,
    defectQty: 0,
    id: 'order-1002',
    operator: '李娜',
    orderNo: 'MO-20261120-002',
    plannedQty: 180,
    productionLine: 'ASSEMBLY-02',
    productName: '精密齿轮组件',
    qrText: 'report://MO-20261120-002?record=1002',
    reportDate: '2026-11-20 10:05',
    status: '已完成',
    workshop: '二车间',
  },
  {
    completedQty: 296,
    defectQty: 7,
    id: 'order-1003',
    operator: '王强',
    orderNo: 'MO-20261119-018',
    plannedQty: 320,
    productionLine: 'CNC-01',
    productName: '铝合金支架',
    qrText: 'report://MO-20261119-018?record=1003',
    reportDate: '2026-11-19 16:40',
    status: '生产中',
    workshop: '一车间',
  },
  {
    completedQty: 92,
    defectQty: 1,
    id: 'order-1004',
    operator: '赵敏',
    orderNo: 'MO-20261119-021',
    plannedQty: 96,
    productionLine: 'SMT-04',
    productName: '工业控制面板',
    qrText: 'report://MO-20261119-021?record=1004',
    reportDate: '2026-11-19 14:15',
    status: '待复核',
    workshop: '三车间',
  },
  {
    completedQty: 450,
    defectQty: 4,
    id: 'order-1005',
    operator: '陈晨',
    orderNo: 'MO-20261118-009',
    plannedQty: 450,
    productionLine: 'PRESS-02',
    productName: '高强度连接件',
    qrText: 'report://MO-20261118-009?record=1005',
    reportDate: '2026-11-18 18:30',
    status: '已完成',
    workshop: '四车间',
  },
  {
    completedQty: 112,
    defectQty: 2,
    id: 'order-1006',
    operator: '刘洋',
    orderNo: 'MO-20261118-012',
    plannedQty: 120,
    productionLine: 'CNC-06',
    productName: '不锈钢阀体',
    qrText: 'report://MO-20261118-012?record=1006',
    reportDate: '2026-11-18 11:10',
    status: '生产中',
    workshop: '一车间',
  },
]

export const templateComponents: TemplateComponent[] = [
  {
    category: '基础元素',
    description: '展示标题、标签和业务字段',
    icon: 'T',
    label: '文本',
    type: 'text',
  },
  {
    category: '基础元素',
    description: '绘制边框、底色和卡片容器',
    icon: '□',
    label: '矩形',
    type: 'rect',
  },
  {
    category: '业务元素',
    description: '绑定报工记录二维码内容',
    icon: 'QR',
    label: '二维码',
    type: 'qrcode',
  },
  {
    category: '业务元素',
    description: '渲染明细数组并自动分页',
    icon: '▦',
    label: '表格',
    type: 'table',
  },
  {
    category: '业务元素',
    description: '输出生产单号等一维码',
    icon: '▥',
    label: '条形码',
    type: 'barcode',
  },
]

function createElement(
  id: string,
  name: string,
  type: string,
  x: number,
  y: number,
  width: number,
  height: number,
  props: Record<string, unknown>,
) {
  return {
    height,
    id,
    locked: false,
    name,
    opacity: 1,
    props,
    rotation: 0,
    type,
    visible: true,
    width,
    x,
    y,
  }
}

export function createReportTemplate(): Record<string, unknown> {
  const elements = [
    createElement('report-border', '报工单边框', 'rect', 10, 10, 190, 277, {
      fill: '#ffffff',
      radius: 3,
      stroke: '#CBD5E1',
      strokeWidth: 0.5,
    }),
    createElement('report-title', '报工标题', 'text', 20, 20, 125, 12, {
      color: '#0F172A',
      fontSize: 20,
      fontWeight: '700',
      text: '工厂生产报工记录',
      textAlign: 'left',
    }),
    createElement('report-status', '报工状态', 'text', 20, 33, 125, 7, {
      color: '#2563EB',
      fontSize: 9,
      fontWeight: '500',
      text: '状态：{{ status }}',
    }),
    createElement('report-qrcode', '报工二维码', 'qrcode', 155, 20, 32, 32, {
      background: '#ffffff',
      borderColor: '#CBD5E1',
      borderWidth: 0.4,
      color: '#0F172A',
      level: 'M',
      logo: '',
      logoSize: 20,
      margin: 1,
      value: '{{ qrText | upper }}',
      version: 0,
    }),
    createElement('report-order-label', '生产单号标签', 'text', 20, 54, 38, 8, {
      color: '#475569',
      fontSize: 10,
      fontWeight: '700',
      text: '生产单号',
    }),
    createElement('report-order', '生产单号', 'text', 60, 54, 125, 8, {
      color: '#0F172A',
      fontSize: 10,
      fontWeight: '700',
      text: '{{ orderNo }}',
    }),
    createElement(
      'report-product-label',
      '产品名称标签',
      'text',
      20,
      68,
      38,
      8,
      {
        color: '#475569',
        fontSize: 10,
        fontWeight: '700',
        text: '产品名称',
      },
    ),
    createElement('report-product', '产品名称', 'text', 60, 68, 125, 8, {
      color: '#0F172A',
      fontSize: 10,
      text: '{{ productName }}',
    }),
    createElement('report-workshop-label', '车间标签', 'text', 20, 82, 38, 8, {
      color: '#475569',
      fontSize: 10,
      fontWeight: '700',
      text: '生产车间',
    }),
    createElement('report-workshop', '生产车间', 'text', 60, 82, 55, 8, {
      color: '#0F172A',
      fontSize: 10,
      text: '{{ workshop }}',
    }),
    createElement('report-line-label', '产线标签', 'text', 120, 82, 25, 8, {
      color: '#475569',
      fontSize: 10,
      fontWeight: '700',
      text: '生产线',
    }),
    createElement('report-line', '生产线', 'text', 147, 82, 38, 8, {
      color: '#0F172A',
      fontSize: 10,
      text: '{{ productionLine }}',
    }),
    createElement(
      'report-operator-label',
      '操作员标签',
      'text',
      20,
      96,
      38,
      8,
      {
        color: '#475569',
        fontSize: 10,
        fontWeight: '700',
        text: '操作员',
      },
    ),
    createElement('report-operator', '操作员', 'text', 60, 96, 55, 8, {
      color: '#0F172A',
      fontSize: 10,
      text: '{{ operator }}',
    }),
    createElement('report-date-label', '报工时间标签', 'text', 120, 96, 25, 8, {
      color: '#475569',
      fontSize: 10,
      fontWeight: '700',
      text: '报工时间',
    }),
    createElement('report-date', '报工时间', 'text', 147, 96, 38, 8, {
      color: '#0F172A',
      fontSize: 9,
      text: '{{ reportDate }}',
    }),
    createElement(
      'report-summary-title',
      '数量摘要标题',
      'text',
      20,
      122,
      165,
      9,
      {
        color: '#0F172A',
        fontSize: 12,
        fontWeight: '700',
        text: '生产数量摘要',
      },
    ),
    createElement(
      'report-summary-box',
      '数量摘要框',
      'rect',
      20,
      136,
      165,
      50,
      {
        fill: '#F8FAFC',
        radius: 2,
        stroke: '#E2E8F0',
        strokeWidth: 0.3,
      },
    ),
    createElement('report-planned', '计划数量', 'text', 28, 146, 45, 12, {
      color: '#334155',
      fontSize: 11,
      fontWeight: '700',
      lineHeight: 1.35,
      text: '计划数量\n{{ plannedQty }}',
      textAlign: 'center',
    }),
    createElement('report-completed', '完成数量', 'text', 78, 146, 45, 12, {
      color: '#16A34A',
      fontSize: 11,
      fontWeight: '700',
      lineHeight: 1.35,
      text: '完成数量\n{{ completedQty }}',
      textAlign: 'center',
    }),
    createElement('report-defect', '不良数量', 'text', 128, 146, 45, 12, {
      color: '#DC2626',
      fontSize: 11,
      fontWeight: '700',
      lineHeight: 1.35,
      text: '不良数量\n{{ defectQty }}',
      textAlign: 'center',
    }),
    createElement('report-footer', '扫码说明', 'text', 20, 260, 165, 10, {
      color: '#64748B',
      fontSize: 8,
      text: '扫码识别本条报工记录，模板可在设计器中继续调整',
      textAlign: 'center',
    }),
  ]

  return {
    dataSources: createDataSources(),
    name: '工厂生产报工单',
    pages: [
      {
        background: '#FFFFFF',
        elements,
        guides: [],
        height: 297,
        id: 'report-page',
        name: '报工记录页',
        width: 210,
      },
    ],
    parserVersion: '1.0.0',
    repeatGroups: [
      {
        collection: 'records',
        columns: 1,
        direction: 'page',
        elementIds: elements.map((item) => item.id),
        gapX: 0,
        gapY: 0,
        id: 'report-repeat',
        name: '报工记录循环区块',
        pageId: 'report-page',
        positionMode: 'fixed',
      },
    ],
    templates: [
      {
        builtin: true,
        id: 'template-blank',
        name: '空白模板',
        page: {
          background: '#FFFFFF',
          elements: [],
          guides: [],
          height: 297,
          id: 'template-blank',
          name: '空白模板',
          width: 210,
        },
      },
    ],
    version: '1.0',
  }
}

function createDataSources() {
  return [
    {
      description: '打印时传入需要输出的报工记录数组',
      key: 'records',
      label: '报工记录',
      sampleData: sampleOrders.slice(0, 2),
      schema: [
        { label: '生产单号', name: 'orderNo', type: 'string' },
        { label: '产品名称', name: 'productName', type: 'string' },
        { label: '生产车间', name: 'workshop', type: 'string' },
        { label: '生产线', name: 'productionLine', type: 'string' },
        { label: '操作员', name: 'operator', type: 'string' },
        { label: '计划数量', name: 'plannedQty', type: 'number' },
        { label: '完成数量', name: 'completedQty', type: 'number' },
        { label: '不良数量', name: 'defectQty', type: 'number' },
        { label: '状态', name: 'status', type: 'string' },
        { label: '报工时间', name: 'reportDate', type: 'date' },
        { label: '二维码内容', name: 'qrText', type: 'string' },
      ],
      type: 'array',
    },
  ]
}

interface CompactTemplateOptions {
  elements: ReturnType<typeof createElement>[]
  height: number
  id: string
  name: string
  width: number
}

function createCompactTemplate(
  options: CompactTemplateOptions,
): Record<string, unknown> {
  const pageId = `${options.id}-page`
  return {
    dataSources: createDataSources(),
    name: options.name,
    pages: [
      {
        background: '#FFFFFF',
        elements: options.elements,
        guides: [],
        height: options.height,
        id: pageId,
        name: options.name,
        width: options.width,
      },
    ],
    parserVersion: '1.0.0',
    repeatGroups: [
      {
        collection: 'records',
        columns: 1,
        direction: 'page',
        elementIds: options.elements.map((item) => item.id),
        gapX: 0,
        gapY: 0,
        id: `${options.id}-repeat`,
        name: '报工记录循环区块',
        pageId,
        positionMode: 'fixed',
      },
    ],
    templates: [],
    version: '1.0',
  }
}

export function createProductionLabelTemplate(): Record<string, unknown> {
  return createCompactTemplate({
    elements: [
      createElement('label-title', '标签标题', 'text', 5, 4, 70, 8, {
        color: '#0F172A',
        fontSize: 14,
        fontWeight: '700',
        text: '生产流转标签',
      }),
      createElement('label-product', '产品名称', 'text', 5, 15, 64, 8, {
        color: '#0F172A',
        fontSize: 12,
        fontWeight: '700',
        text: '{{ productName }}',
      }),
      createElement('label-order', '生产单号', 'text', 5, 25, 64, 7, {
        color: '#334155',
        fontSize: 9,
        text: '单号：{{ orderNo }}',
      }),
      createElement('label-workshop', '车间产线', 'text', 5, 34, 64, 7, {
        color: '#334155',
        fontSize: 9,
        text: '{{ workshop }} / {{ productionLine }}',
      }),
      createElement('label-quantity', '完成数量', 'text', 5, 43, 64, 7, {
        color: '#0F172A',
        fontSize: 10,
        fontWeight: '700',
        text: '完成数量：{{ completedQty }}',
      }),
      createElement('label-date', '报工时间', 'text', 5, 53, 64, 7, {
        color: '#64748B',
        fontSize: 8,
        text: '{{ reportDate }}',
      }),
      createElement('label-qr', '记录二维码', 'qrcode', 72, 22, 23, 23, {
        background: '#FFFFFF',
        color: '#0F172A',
        level: 'M',
        margin: 1,
        value: '{{ qrText }}',
      }),
    ],
    height: 70,
    id: 'production-label',
    name: '生产流转标签',
    width: 100,
  })
}

export function createQualityCardTemplate(): Record<string, unknown> {
  return createCompactTemplate({
    elements: [
      createElement('quality-border', '记录卡边框', 'rect', 8, 8, 132, 194, {
        fill: '#FFFFFF',
        stroke: '#94A3B8',
        strokeWidth: 0.4,
      }),
      createElement('quality-title', '记录卡标题', 'text', 16, 17, 116, 12, {
        color: '#0F172A',
        fontSize: 18,
        fontWeight: '700',
        text: '生产质量记录卡',
        textAlign: 'center',
      }),
      createElement('quality-order', '生产单号', 'text', 16, 40, 116, 9, {
        color: '#0F172A',
        fontSize: 11,
        text: '生产单号：{{ orderNo }}',
      }),
      createElement('quality-product', '产品名称', 'text', 16, 53, 116, 9, {
        color: '#0F172A',
        fontSize: 11,
        text: '产品名称：{{ productName }}',
      }),
      createElement('quality-line', '车间产线', 'text', 16, 66, 116, 9, {
        color: '#334155',
        fontSize: 10,
        text: '生产位置：{{ workshop }} / {{ productionLine }}',
      }),
      createElement('quality-operator', '操作员', 'text', 16, 79, 116, 9, {
        color: '#334155',
        fontSize: 10,
        text: '操作员：{{ operator }}',
      }),
      createElement('quality-summary', '质量数量', 'text', 16, 101, 116, 28, {
        color: '#0F172A',
        fontSize: 11,
        lineHeight: 1.6,
        text: '计划数量：{{ plannedQty }}\n完成数量：{{ completedQty }}\n不良数量：{{ defectQty }}',
      }),
      createElement('quality-status', '报工状态', 'text', 16, 141, 76, 9, {
        color: '#2563EB',
        fontSize: 10,
        text: '状态：{{ status }}',
      }),
      createElement('quality-date', '报工时间', 'text', 16, 154, 76, 9, {
        color: '#64748B',
        fontSize: 9,
        text: '报工时间：{{ reportDate }}',
      }),
      createElement('quality-qr', '记录二维码', 'qrcode', 102, 144, 25, 25, {
        background: '#FFFFFF',
        color: '#0F172A',
        level: 'M',
        margin: 1,
        value: '{{ qrText }}',
      }),
      createElement('quality-sign', '签名栏', 'text', 16, 183, 116, 8, {
        color: '#334155',
        fontSize: 10,
        text: '复核人：________________',
      }),
    ],
    height: 210,
    id: 'quality-card',
    name: '生产质量记录卡',
    width: 148,
  })
}
