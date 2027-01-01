import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// 部署沙箱通过 PORT 注入端口；本地开发默认 5173。
const port = Number(process.env.PORT) || 5173;

export default defineConfig({
  base: './',
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port,
    strictPort: Boolean(process.env.PORT),
    allowedHosts: true
  },
  preview: {
    host: '0.0.0.0',
    port,
    allowedHosts: true
  }
});
