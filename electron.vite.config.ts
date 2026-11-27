import { resolve } from 'path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'
import { phonePageDev } from './scripts/phone-page-dev'

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    build: {
      rollupOptions: {
        input: {
          index: resolve('src/main/index.ts'),
          gateway: resolve('src/main/connectors/gateway.ts')
        }
      }
    }
  },
  preload: { plugins: [externalizeDepsPlugin()] },
  renderer: {
    resolve: { alias: { '@': resolve('src/renderer/src') } },
    plugins: [react(), phonePageDev()],
    build: {
      rollupOptions: {
        // mobile.html is the page paired phones load from the computer
        input: { index: resolve('src/renderer/index.html'), mobile: resolve('src/renderer/mobile.html') }
      }
    }
  }
})
