import react from '@vitejs/plugin-react'
import { cp } from 'node:fs/promises'
import path from 'node:path'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'studyhub-pdf-resources',
      apply: 'build',
      async writeBundle({ dir }) {
        if (!dir) return
        const pdfPackage = path.resolve(
          import.meta.dirname,
          'node_modules/pdfjs-dist'
        )
        await Promise.all(
          ['cmaps', 'standard_fonts', 'wasm'].map((folder) =>
            cp(
              path.join(pdfPackage, folder),
              path.join(dir, 'assets', 'pdfjs', folder),
              { recursive: true }
            )
          )
        )
      },
    },
  ],
  server: {
    proxy: {
      '/backend': {
        target: 'http://127.0.0.1:8000',
        rewrite: (url) => url.replace(/^\/backend/, ''),
      },
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  css: {
    modules: {
      localsConvention: 'camelCaseOnly',
    },
  },
})
