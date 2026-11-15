/**
 * 独立 Web 版设计器（不依赖 Playground 外壳）。
 * 仅从 `@printstack/print-studio/designer` 子路径导入，避免与主入口产生重复模块实例
 * （elementRegistry 等全局单例必须唯一）；attachDesigner 未传 studio 时自建实例。
 */
import { attachDesigner } from '@printstack/print-studio/designer'
import '@printstack/print-studio/style.css'

import './styles.css'

const STORAGE_KEY = 'print-studio:designer:document'

// 文档持久化到 localStorage：刷新后自动恢复上次编辑内容
const container = document.getElementById('designer')
if (!container) {
  throw new Error('Designer container is missing')
}

const mounted = attachDesigner(container, {
  onError: (error) => {
    console.error(error)
  },
  persistPreferences: true,
  storage: {
    get: () => localStorage.getItem(STORAGE_KEY),
    set: (document) => localStorage.setItem(STORAGE_KEY, document),
  },
})

void mounted.ready.catch(console.error)
