import tailwindcss from '@tailwindcss/vite'
import assert from 'node:assert/strict'
import { defineConfig } from 'vite'

export default defineConfig({
  build: {
    cssCodeSplit: true,
    rolldownOptions: {
      input: ['theme.css', 'design-system.css', 'printer.mjs'],
      preserveEntrySignatures: 'strict',
    },
  },
  plugins: [
    tailwindcss(),
    {
      generateBundle(_options, bundle) {
        assert.ok(
          !Object.values(bundle).some((entry) => {
            return (
              entry.type === 'chunk' &&
              Object.keys(entry.modules).some((id) => {
                return /[/\\]node_modules[/\\]pdf-lib[/\\]/.test(id)
              })
            )
          }),
          'The packed printer must not load pdf-lib from the host dependency graph',
        )
      },
      name: 'verify-pdf-dependency',
    },
  ],
})
