// `electron-vite dev` serves only the desktop window. The app hands the phone page out from disk, so in
// development it is built here in watch mode; without this the phone keeps getting the last `npm run build`.
import react from '@vitejs/plugin-react'
import { resolve } from 'path'
import { build, type Plugin } from 'vite'

export function phonePageDev(): Plugin {
  return {
    name: 'brandy-phone-page',
    apply: 'serve',
    configureServer(server) {
      const watching = build({
        configFile: false, root: resolve('src/renderer'), base: './', logLevel: 'warn',
        plugins: [react()], resolve: { alias: { '@': resolve('src/renderer/src') } },
        build: {
          outDir: resolve('out/mobile'), emptyOutDir: true, watch: {},
          rollupOptions: { input: resolve('src/renderer/mobile.html') }
        }
      }).catch((e: unknown) => server.config.logger.error(`phone page: ${String(e)}`))
      server.httpServer?.once('close', () => {
        void watching.then(w => { if (w && 'close' in w) void w.close() })
      })
    }
  }
}
