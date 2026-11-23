import type { AcceptedPlugin } from 'postcss'
import type { Plugin } from 'vite'

import postcss from 'postcss'
import selectorParser from 'postcss-selector-parser'

/**
 * 产物 CSS 作用域插件：全局选择器（:host / :root / body / html / #app）重写为
 * [data-print-studio]，其余选择器统一前置该属性，使样式随宿主挂载节点生效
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

/** postcss 选择器改写：全局根选择器替换为设计器根属性，其余统一限定作用域。 */
export function scopeToPrintStudio(): AcceptedPlugin {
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
          let scoped = false
          selector.walk((node) => {
            if (
              ((node.type === 'pseudo' && node.value === ':root') ||
                (node.type === 'tag' && node.value === 'html')) &&
              node.parent === selector &&
              !selector.nodes.some(
                (candidate) =>
                  candidate.type === 'pseudo' &&
                  candidate.value.startsWith('::'),
              )
            ) {
              let end = node.next()
              let hasCondition = false
              while (end && end.type !== 'combinator') {
                if (
                  end.type === 'attribute' ||
                  (end.type === 'pseudo' && end.value === ':not')
                ) {
                  hasCondition = true
                }
                end = end.next()
              }
              if (hasCondition) {
                const scope = selectorParser.attribute({
                  attribute: 'data-print-studio',
                  raws: {},
                  value: undefined,
                })
                if (end) {
                  selector.insertBefore(
                    end,
                    selectorParser.combinator({ value: ' ' }),
                  )
                  selector.insertBefore(end, scope)
                } else {
                  selector.append(selectorParser.combinator({ value: ' ' }))
                  selector.append(scope)
                }
                scoped = true
                return false
              }
            }
            if (
              (node.type === 'pseudo' &&
                [':host', ':root'].includes(node.value)) ||
              (node.type === 'tag' && ['body', 'html'].includes(node.value)) ||
              (node.type === 'id' && node.value === 'app')
            ) {
              node.replaceWith(
                selectorParser.attribute({
                  attribute: 'data-print-studio',
                  raws: {},
                  value: undefined,
                }),
              )
            }
          })
          if (
            !scoped &&
            !selector.toString().trim().startsWith('[data-print-studio]')
          ) {
            selector.prepend(selectorParser.combinator({ value: ' ' }))
            selector.prepend(
              selectorParser.attribute({
                attribute: 'data-print-studio',
                raws: {},
                value: undefined,
              }),
            )
          }
        })
      }).processSync(rule.selector)
    },
  }
}
