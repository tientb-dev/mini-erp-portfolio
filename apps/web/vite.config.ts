import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  envDir: '../..',
  server: { port: 5180 },
  // OA7.3: full editor flows with MUI DataGrid in jsdom take 2–5 s under parallel workers; 5 s default was flaky.
  test: { environment: 'jsdom', setupFiles: ['src/test/setup.ts'], testTimeout: 15000 },
});
