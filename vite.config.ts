import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  // Relative paths, so the build runs from any folder (GitHub Pages included).
  base: './',
  plugins: [svelte()],
})
