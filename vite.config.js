import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { resolve } from 'node:path'

function versionServiceWorker() {
  let outputDirectory

  return {
    name: 'continuum-service-worker-version',
    apply: 'build',

    configResolved(config) {
      outputDirectory = resolve(
        config.root,
        config.build.outDir
      )
    },

    closeBundle() {
      const file = resolve(outputDirectory, 'sw.js')
      const version = randomUUID()

      const source = readFileSync(file, 'utf8')

      writeFileSync(
        file,
        source.replaceAll('__BUILD_VERSION__', version)
      )

      console.log(
        'Continuum offline cache version:', version
      )
    }
  }
}

export default defineConfig({
  plugins: [
    react(),
    versionServiceWorker()
  ],

  server: {
    host: '0.0.0.0',
    port: 5173,

    proxy: {
      '/api': {
        target: 'http://localhost:4000',
        changeOrigin: true
      }
    }
  }
})