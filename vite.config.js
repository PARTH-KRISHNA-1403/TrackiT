import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { runDbQuery } from './api/db.js'

function localApiDbPlugin(env) {
  const attachMiddleware = (middlewares) => {
    middlewares.use('/api/db', async (req, res) => {
      if (req.method !== 'POST') {
        res.statusCode = 405
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify({ data: null, error: { message: 'Method not allowed' } }))
        return
      }

      try {
        // Ensure server-side env vars from .env.local are available during local dev
        for (const key of ['DATABASE_URL', 'DATABASE_URL_UNPOOLED', 'VITE_NEON_DATABASE_URL', 'POSTGRES_URL']) {
          if (!process.env[key] && env[key]) {
            process.env[key] = env[key]
          }
        }

        const chunks = []
        for await (const chunk of req) {
          chunks.push(chunk)
        }
        const rawBody = Buffer.concat(chunks).toString('utf8')
        const payload = rawBody ? JSON.parse(rawBody) : {}
        const result = await runDbQuery(payload)

        res.statusCode = 200
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify(result))
      } catch (err) {
        console.error('Local API DB Error:', err)
        res.statusCode = 500
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify({ data: null, error: { message: err?.message || 'Database query failed' } }))
      }
    })
  }

  return {
    name: 'local-api-db',
    configureServer(server) {
      attachMiddleware(server.middlewares)
    },
    configurePreviewServer(server) {
      attachMiddleware(server.middlewares)
    }
  }
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')

  return {
    plugins: [
      react(),
      localApiDbPlugin(env),
      VitePWA({
        registerType: 'autoUpdate',
        manifest: {
          name: 'Grocery Tracker',
          short_name: 'Groceries',
          description: 'Track your personal grocery purchases and analyze prices',
          theme_color: '#4f46e5',
          icons: [
            {
              src: '/vite.svg',
              sizes: '192x192',
              type: 'image/svg+xml'
            },
            {
              src: '/vite.svg',
              sizes: '512x512',
              type: 'image/svg+xml'
            }
          ]
        }
      })
    ],
    base: process.env.VITE_BASE_PATH || "/"
  }
})
