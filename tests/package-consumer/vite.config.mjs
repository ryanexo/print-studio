import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  build: {
    cssCodeSplit: true,
    rolldownOptions: { input: ['theme.css', 'design-system.css'] },
  },
  plugins: [tailwindcss()],
})
