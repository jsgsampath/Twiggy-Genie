import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
const backend=process.env.VITE_DEV_PROXY_TARGET??'http://localhost:4000';
export default defineConfig({plugins:[react(),tailwind()],build:{outDir:'dist/web'},publicDir:'web/public',server:{proxy:{'/api':backend,'/mcp':backend}}});
