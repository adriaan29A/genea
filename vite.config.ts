import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Relative base so the app works when deployed to a subpath (e.g. GitHub Pages)
  base: './',
});