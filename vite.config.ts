import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
// fileURLToPath 会正确解码非 ASCII 路径，避免中文目录下别名被百分号编码导致构建找不到模块。
export default defineConfig({ plugins: [react()], resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } } });
