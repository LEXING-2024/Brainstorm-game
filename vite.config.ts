import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  server: {
    port: 5173,
    host: '127.0.0.1',
  },
  build: {
    target: 'es2020',
    rollupOptions: {
      input: {
        home: 'index.html',
        gaotai: 'games/gaotai/index.html',
        wuyanqu: 'games/wuyanqu/index.html',
        duiliu: 'games/duiliu/index.html',
        yangliu: 'games/yangliu/index.html',
      },
    },
  },
})
