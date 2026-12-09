// Builds the website in web/ (React). `npm run dev:web` serves it with live reload on
// http://localhost:5173 and passes /api requests to the API on port 4000 (`npm run dev`).
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  root: 'web',
  plugins: [react()],
  server: { port: 5173, proxy: { '/api': 'http://localhost:4000' } },
  build: { outDir: 'dist', emptyOutDir: true },
});
