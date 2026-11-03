/**
 * 元素注册中心 —— 整个组件最核心的扩展点。
 *
 * 一种"元素"（文本、矩形、条码……）由一份 ElementDefinition 完整描述：
 *  - 设计器侧：默认尺寸、工具栏信息、属性面板 Schema、画布预览组件
 *  - 解析器侧：toHtml / toPdf 两个序列化钩子
 *
 * 设计器的工具栏、画布渲染、属性面板，以及 HTML / PDF 解析器全部由注册表
 * 驱动：注册新定义即可获得全部能力，删除定义即从整个系统消失，没有任何
 * 硬编码的 if-else 分支。
 */

import type { jsPDF } from 'jspdf'
import type { Component } from 'vue'
import type {
  ElementNode,
  InspectorSection,
  PageNode,
  PrintDocument,
} from './types'
import type { PdfDraw } from './render/pdf-draw'

export interface HtmlElementContext {
  node: ElementNode
  props: Record<string, unknown>
  page: PageNode
  document: PrintDocument
}

export interface PdfElementContext {
  node: ElementNode
  props: Record<string, unknown>
  page: PageNode
  document: PrintDocument
  /** jsPDF 实例，单位 mm，坐标原点为页面左上角；仅处理无旋转状态 */
  pdf: jsPDF
  /** PDF 绘制助手（颜色 / 文本 / 图片等） */
  draw: PdfDraw
}

export interface ElementDefinition {
  /** 全局唯一类型标识 */
  type: string
  /** 显示名称（工具栏 / 图层面板 / 属性面板） */
  label: string
  /** 图标名称，见 designer/ui/icons.ts */
  icon: string
  /** 工具栏排序，越小越靠前 */
  order: number
  /** 主工具快捷键（无修饰键） */
  shortcut?: string
  /** 拖拽创建时的默认尺寸（mm） */
  defaultSize: { width: number, height: number }
  /** 创建实例时的类型专属属性 */
  createProps: () => Record<string, unknown>
  /** 属性面板 Schema */
  inspectorSections: InspectorSection[]
  /** 画布内的设计时预览组件 */
  previewComponent: Component
  /** 双击是否进入画布内联编辑（文本类元素） */
  inlineEditable?: boolean
  /**
   * 输出该元素的 HTML 片段（元素内部内容，不含定位外壳）。
   * 必须是合法的 XHTML 片段（标签闭合、属性引号），因为 PDF 解析器
   * 会通过 foreignObject 把这段 HTML 光栅化以支持旋转元素。
   */
  toHtml: (ctx: HtmlElementContext) => string
  /** 在 jsPDF 上绘制该元素（仅在无旋转时调用，旋转由解析器统一光栅化处理） */
  toPdf: (ctx: PdfElementContext) => void | Promise<void>
}

export class ElementRegistry {
  private definitions = new Map<string, ElementDefinition>()

  register(definition: ElementDefinition): void {
    if (this.definitions.has(definition.type)) {
      throw new Error(`元素类型 "${definition.type}" 已注册`)
    }
    this.definitions.set(definition.type, definition)
  }

  unregister(type: string): boolean {
    return this.definitions.delete(type)
  }

  get(type: string): ElementDefinition | undefined {
    return this.definitions.get(type)
  }

  /** 稳定排序的全部定义（按 order，再按 type） */
  list(): ElementDefinition[] {
    return [...this.definitions.values()].sort((a, b) => {
      if (a.order !== b.order) {
        return a.order - b.order
      }
      return a.type.localeCompare(b.type)
    })
  }

  /** 生成工具栏用的元素工具项 */
  toolItems(): { type: string, label: string, icon: string, shortcut?: string }[] {
    return this.list().map(def => ({
      type: def.type,
      label: def.label,
      icon: def.icon,
      shortcut: def.shortcut,
    }))
  }
}

/** 全局元素注册表单例 */
export const elementRegistry = new ElementRegistry()

/** 定义元素的便捷函数，仅为类型推断服务 */
export function defineElement(definition: ElementDefinition): ElementDefinition {
  return definition
}
