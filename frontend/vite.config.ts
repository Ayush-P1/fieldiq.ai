import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// In development the frontend and the FastAPI backend run on different ports.
// These proxies forward the backend routes so the app works with a plain
// `npm run dev`. In production FastAPI serves the built frontend itself, so
// same-origin requests hit the API directly.
const BACKEND = 'http://127.0.0.1:8000'
const backendProxy = {
  target: BACKEND,
  changeOrigin: true,
}

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
  ],
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:8000',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
      '/over': backendProxy,
      '/leaderboard': backendProxy,
      '/metrics': backendProxy,
      '/health': backendProxy,
      '/analyse': backendProxy,
      '/chat': backendProxy,
      '/scenarios': backendProxy,
    },
  },
})
