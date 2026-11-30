import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

// 프론트 9512 ↔ 백엔드 9532. 외부 nginx(p12.sumzip.com)는 9512로만 프록시하므로
// /api 는 이 서버가 백엔드로 중계한다 (dev·preview 공통).
const proxy = { '/api': { target: 'http://127.0.0.1:9532', changeOrigin: false, xfwd: true } };
const allowedHosts = ['p12.sumzip.com', '.sumzip.com', 'localhost', '127.0.0.1'];

export default defineConfig({
  plugins: [vue()],
  resolve: { alias: { '@': '/src' } },
  server: { host: '0.0.0.0', port: 9512, strictPort: true, proxy, allowedHosts },
  preview: { host: '0.0.0.0', port: 9512, strictPort: true, proxy, allowedHosts },
  build: { outDir: 'dist', sourcemap: false },
});
