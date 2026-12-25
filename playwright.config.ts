import {defineConfig} from '@playwright/test';
import {mkdirSync} from 'node:fs';
mkdirSync('reports',{recursive:true});
export default defineConfig({testDir:'e2e',use:{baseURL:process.env.PLAYWRIGHT_BASE_URL??'http://localhost:5173',browserName:'chromium'},timeout:30000,
 webServer:process.env.PLAYWRIGHT_EXISTING==='1'?undefined:{command:'npm run dev',url:'http://localhost:5173',env:{GROQ_API_KEY:'',GENIE_OFFLINE_TEST:'1'},reuseExistingServer:false,timeout:60000}});
