import { defineConfig } from 'vite'
import { svelte } from '@sveltejs/vite-plugin-svelte'

const proxy = { '/api': 'http://127.0.0.1:5189' }
export default defineConfig({
  plugins: [svelte()],
  base: './',
  server: { proxy },
  preview: { proxy },
})
