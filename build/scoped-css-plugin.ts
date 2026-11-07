import type { AcceptedPlugin } from 'postcss'
import type { Plugin } from 'vite'

import postcss from 'postcss'
import selectorParser from 'postcss-selector-parser'

/**
 * 产物 CSS 作用域插件：全局选择器（:host / :root / body / html / #app）重写为
 * .print-studio，其余选择器统一前置 .print-studio，使样式随宿主挂载节点生效
 * 而不污染宿主页面。
 */
export function scopedCssPlugin(): Plugin {
  return {
    enforce: 'post',
    async generateBundle(_options, bundle) {
      for (const asset of Object.values(bundle)) {
        if (asset.type !== 'asset' || !asset.fileName.endsWith('.css')) {
          continue
        }
        const result = await postcss([scopeToPrintStudio()]).process(
          String(asset.source),
          { from: undefined },
        )
        asset.source = result.css
      }
    },
    name: 'print-studio-scoped-css',
  }
}

/** postcss 选择器改写：全局根选择器替换为 .print-studio，其余统一加前缀 */
function scopeToPrintStudio(): AcceptedPlugin {
  return {
    postcssPlugin: 'print-studio-scope',
    Rule(rule) {
      if (
        rule.parent?.type === 'atrule' &&
        /keyframes$/i.test(rule.parent.name)
      ) {
        return
      }
      rule.selector = selectorParser((selectors) => {
        selectors.each((selector) => {
          selector.walk((node) => {
            if (
              (node.type === 'pseudo' &&
                [':host', ':root'].includes(node.value)) ||
              (node.type === 'tag' && ['body', 'html'].includes(node.value)) ||
              (node.type === 'id' && node.value === 'app')
            ) {
              node.replaceWith(
                selectorParser.className({ value: 'print-studio' }),
              )
            }
          })
          if (!selector.toString().trim().startsWith('.print-studio')) {
            selector.prepend(selectorParser.combinator({ value: ' ' }))
            selector.prepend(
              selectorParser.className({ value: 'print-studio' }),
            )
          }
        })
      }).processSync(rule.selector)
    },
  }
}
