import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Dev server proxy to avoid CORS during local development.
  // Routes matching the keys will be proxied to the target backend.
  server: {
    proxy: {
      // Example: proxy requests starting with /gpsdata to your backend at 127.0.0.1:8000
      // Adjust the path and target to match your backend endpoint.
      '/gpsdata': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
        secure: false,
      },
      // If you prefer to use /api/points in the client, proxy that too:
      '/api': {
        target: 'http://127.0.0.1:8000',
        changeOrigin: true,
        secure: false,
      },
    },
  },
})
