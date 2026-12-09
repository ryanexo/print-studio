import js from '@eslint/js'
import skipFormatting from 'eslint-config-prettier/flat'
import importX from 'eslint-plugin-import-x'
import oxlint from 'eslint-plugin-oxlint'
import perfectionist from 'eslint-plugin-perfectionist'
import unusedImports from 'eslint-plugin-unused-imports'
import pluginVue from 'eslint-plugin-vue'
import { defineConfig, globalIgnores } from 'eslint/config'
import tseslint from 'typescript-eslint'

export default defineConfig(
  {
    files: ['**/*.{vue,ts,mts,tsx}'],
    name: 'app/files-to-lint',
  },

  globalIgnores([
    '**/dist/**',
    '**/dist-ssr/**',
    '**/lib/**',
    'docs/**',
    '**/coverage/**',
    '**/test-results/**',
    '**/playwright-report/**',
    '**/auto-imports.d.ts',
    '**/components.d.ts',
  ]),

  ...pluginVue.configs['flat/recommended'],

  {
    files: ['**/*.vue'],
    languageOptions: {
      parserOptions: {
        ecmaFeatures: { jsx: true },
        extraFileExtensions: ['.vue'],
        parser: tseslint.parser,
      },
    },
    name: 'app/vue-script-ts',
  },

  skipFormatting,

  {
    name: 'app/import-x',
    plugins: {
      'import-x': importX,
    },
    rules: {
      'import-x/consistent-type-specifier-style': ['error', 'prefer-top-level'],
      'import-x/first': 'error',
      'import-x/newline-after-import': 'error',
      'import-x/no-duplicates': 'error',
      'import-x/no-mutable-exports': 'error',
      'import-x/no-named-default': 'error',
      'import-x/no-self-import': 'error',
      'import-x/no-unresolved': 'off',
      'import-x/no-webpack-loader-syntax': 'error',
    },
  },

  {
    name: 'app/unused-imports',
    plugins: {
      'unused-imports': unusedImports,
    },
    rules: {
      'no-unused-vars': 'off',
      'unused-imports/no-unused-imports': 'error',
      'unused-imports/no-unused-vars': [
        'warn',
        {
          args: 'after-used',
          argsIgnorePattern: '^_',
          vars: 'all',
          varsIgnorePattern: '^_',
        },
      ],
    },
  },

  perfectionist.configs['recommended-natural'],

  {
    name: 'app/perfectionist-overrides',
    rules: {
      'no-debugger': 'off',
      'perfectionist/sort-modules': 'off',
    },
  },

  {
    extends: [js.configs.recommended, tseslint.configs.recommended],
    files: ['**/*.{js,ts,tsx}'],
    name: 'app/typescript',
    rules: {
      '@typescript-eslint/ban-ts-comment': [
        'error',
        {
          'ts-check': false,
          'ts-expect-error': 'allow-with-description',
          'ts-ignore': 'allow-with-description',
          'ts-nocheck': 'allow-with-description',
        },
      ],

      // 该规则在无类型信息时无法可靠区分值/类型导入（尤其 .vue 模板中的值使用），
      // 其自动修复曾把值导入错误移入 import type，导致 TS1361 编译错误，故关闭。
      '@typescript-eslint/consistent-type-imports': 'off',
      '@typescript-eslint/explicit-function-return-type': 'off',
      '@typescript-eslint/explicit-module-boundary-types': 'off',
      '@typescript-eslint/no-empty-function': [
        'error',
        {
          allow: ['arrowFunctions', 'functions', 'methods'],
        },
      ],
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-invalid-void-type': 'off',
      '@typescript-eslint/no-namespace': 'off',
      '@typescript-eslint/no-non-null-assertion': 'error',
      '@typescript-eslint/no-unused-expressions': 'off',
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
        },
      ],
      '@typescript-eslint/no-use-before-define': 'off',
      '@typescript-eslint/no-var-requires': 'error',
      '@typescript-eslint/unified-signatures': 'off',
      'perfectionist/sort-modules': 'off',
      'unused-imports/no-unused-vars': 'off',
    },
  },

  {
    name: 'app/general-overrides',
    rules: {
      '@typescript-eslint/no-empty-object-type': 'off',
      '@typescript-eslint/no-explicit-any': 'off',
      'no-multiple-empty-lines': ['error', { max: 1, maxBOF: 0, maxEOF: 0 }],
      'vue/multi-word-component-names': 'off',
      'vue/no-mutating-props': 'error',
      // TSX 中内联定义测试用组件是合法场景，单文件单组件约束只适用于 SFC
      'vue/one-component-per-file': 'off',
      // 与 perfectionist/sort-objects 对同一组件选项对象的排序互相冲突，让位给统一排序
      'vue/order-in-components': 'off',
    },
  },

  {
    name: 'app/vue-self-closing',
    rules: {
      'vue/html-self-closing': [
        'error',
        {
          html: {
            component: 'always',
            normal: 'never',
            void: 'always',
          },
          math: 'always',
          svg: 'always',
        },
      ],
    },
  },

  oxlint.configs['flat/recommended'],

  {
    files: [
      'packages/print-studio/src/**/*.{ts,tsx,vue}',
      'apps/designer-web/src/**/*.{ts,tsx,vue}',
      'apps/desktop/src/**/*.{ts,tsx,vue}',
      'packages/bridge/src/**/*.ts',
    ],
    rules: {
      curly: ['error', 'all'],
      'no-nested-ternary': 'error',
      'no-restricted-syntax': [
        'error',
        {
          message: 'Return objects explicitly inside a function body.',
          selector: 'ArrowFunctionExpression > ObjectExpression.body',
        },
        {
          message: 'Return objects explicitly inside a function body.',
          selector:
            'ArrowFunctionExpression > TSAsExpression.body > ObjectExpression.expression',
        },
        {
          message: 'Do not bypass contracts with as any.',
          selector: 'TSAsExpression[typeAnnotation.type="TSAnyKeyword"]',
        },
        {
          message: 'Store the awaited result before accessing its members.',
          selector: 'MemberExpression > AwaitExpression.object',
        },
      ],
    },
  },

  {
    files: [
      'packages/print-studio/src/**/*.vue',
      'apps/designer-web/src/**/*.vue',
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              importNames: ['useEditorStore'],
              message: 'Access the store through useEditorContext().store().',
              name: '@/designer/stores/editor-store',
            },
          ],
        },
      ],
      'vue/block-order': ['error', { order: ['script', 'template', 'style'] }],
      'vue/no-restricted-syntax': [
        'error',
        {
          message:
            'Component event payloads are not necessarily DOM events. Handle the typed payload explicitly or put DOM modifiers on a native wrapper. Only t-button click is verified to pass a MouseEvent.',
          selector:
            'VElement[name=/^[A-Z]|-/]:not([name="t-button"]) > VStartTag > VAttribute[directive=true][key.name.name="on"] > VDirectiveKey > VIdentifier.modifiers:not([name="once"])',
        },
        {
          message:
            'Only t-button click is verified to pass a MouseEvent. Handle other component event payloads explicitly.',
          selector:
            'VElement[name="t-button"] > VStartTag > VAttribute[directive=true][key.name.name="on"] > VDirectiveKey:not([argument.name="click"]) > VIdentifier.modifiers:not([name="once"])',
        },
      ],
    },
  },

  {
    files: ['apps/desktop/src/renderer/**/*.{ts,tsx,mts,js,jsx,mjs,vue}'],
    name: 'desktop/print-studio-runtime-boundary',
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@printstack/print-studio/ui',
                '@printstack/print-studio/vue',
                '@printstack/print-studio/ui/**',
                '@printstack/print-studio/vue/**',
                '**/packages/print-studio/src',
                '**/packages/print-studio/src/**',
              ],
              message:
                'Use desktop UI components or a standalone Print Studio mount API; do not mix Vue runtimes.',
            },
          ],
        },
      ],
    },
  },

  {
    files: ['packages/print-studio/src/designer/interactions/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/stores/editor-store'],
              importNames: ['useEditorStore'],
              message: 'Inject the caller store into interactions.',
            },
          ],
        },
      ],
    },
  },

  {
    files: [
      'packages/print-studio/src/core/**/*.ts',
      'packages/print-studio/src/parser/**/*.ts',
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: ['**/designer/**', 'vue', '**/*.vue'],
        },
      ],
    },
  },
)
