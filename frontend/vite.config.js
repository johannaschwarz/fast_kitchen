import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react-swc'

// https://vite.dev/config/
export default defineConfig(({ isSsrBuild }) => ({
  plugins: [react()],
  // Bundle every dependency into the server build, so the server needs no node_modules.
  ssr: { noExternal: true },
  build: isSsrBuild
    ? { copyPublicDir: false, rollupOptions: { output: { entryFileNames: '[name].mjs' } } }
    : {},
}))
