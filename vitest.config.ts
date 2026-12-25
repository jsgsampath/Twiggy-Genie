import {defineConfig} from 'vitest/config';
export default defineConfig({test:{include:['tests/**/*.test.ts','tests/**/*.test.mjs'],setupFiles:['./tests/setup.ts'],fileParallelism:false,testTimeout:30000}});
