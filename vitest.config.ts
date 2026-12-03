import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('.', import.meta.url)) },
  },
  test: {
    environment: 'node',
    // Only the pure logic. Rendering is checked against the deployed app with
    // Playwright, and the view maths against Postgres in supabase/tests.
    include: ['lib/**/*.test.ts'],
  },
})
