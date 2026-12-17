import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // Default Vite binds to `localhost`, which on this box resolves to ::1 only.
    // Browsers that try 127.0.0.1 first get ERR_CONNECTION_REFUSED and a blank page.
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
  },
})
