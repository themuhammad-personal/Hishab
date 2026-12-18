import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { relative, join } from 'node:path'

// হিসাব is a fully static, offline app: no server, no env variables, no database.
// `base: './'` lets the build run from any folder on any static host.
export default defineConfig(async () => {
  const plugins = [react(), tailwindcss()]
  try {
    // @ts-expect-error Optional preview plugin does not ship type declarations.
    const m = await import('./.vite-source-tags.js')
    plugins.push(m.sourceTags())
  } catch { /* A standalone source checkout builds without the preview plugin. */ }

  return {
    base: './',
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
    build: {
      // The on-device intent model is one large JSON chunk; it is lazy-loaded with the assistant.
      chunkSizeWarningLimit: 1200,
      rollupOptions: { output: { manualChunks: { react: ['react', 'react-dom/client', 'react-router-dom'] } } },
    },
    plugins: [...plugins, {
      name: 'hishab-offline',
      apply: 'build' as const,
      // A private ledger ships no analytics or session-recording scripts.
      transformIndexHtml(html: string) {
        return html.replace(/<script data-arena-(?:recording|views)[^>]*>[\s\S]*?<\/script>/g, '')
      },
      // The worker gets a content hash and the exact list of files to keep offline.
      closeBundle() {
        const files = readdirSync('dist', { recursive: true, withFileTypes: true })
          .filter((f) => f.isFile() && !f.name.startsWith('.') && f.name !== 'sw.js' && f.name !== 'files.json')
          .map((f) => relative('dist', join(f.parentPath, f.name)).replaceAll('\\', '/'))
          .sort()
        const worker = readFileSync('src/offline-worker.js', 'utf8')
        const hash = createHash('sha256').update(worker)
        for (const path of files) hash.update(path).update(readFileSync(`dist/${path}`))
        const version = hash.digest('hex').slice(0, 16)
        writeFileSync('dist/files.json', JSON.stringify({ version, files }))
        writeFileSync('dist/sw.js', `const VERSION='${version}', FILES=${JSON.stringify(files)};\n${worker}`)
      },
    }],
  }
})
