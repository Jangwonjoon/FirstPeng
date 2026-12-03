import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Connect, type Plugin } from 'vite'
import archiveManifest from './public/data/archive-v1/manifest.json'
import { GET as forecast } from './api/forecast'
import { GET as forecastRecord } from './api/forecast-record'
import { GET as googleTrends } from './api/google-trends'
import { GET as liveTrends } from './api/live-trends'
import { handleTrackedTrendRequest } from './server/tracked-trends'

const archiveIds = new Set(archiveManifest.datasets.map(({ id }) => id))

const serveApi: Connect.NextHandleFunction = async (incoming, outgoing, next) => {
  const url = new URL(incoming.url ?? '/', 'http://localhost')
  const path = url.pathname
  const archive = /^\/api\/archive(?:\/([a-z0-9-]+))?$/.exec(path)
  if (archive?.[1] && !archiveIds.has(archive[1])) {
    outgoing.writeHead(404, { 'Content-Type': 'application/json' })
    outgoing.end(JSON.stringify({ error: 'Archive dataset not found' }))
    return
  }
  if (archive && (incoming.method === 'GET' || incoming.method === 'HEAD')) {
    incoming.url = '/data/archive-v1/' + (archive[1] ?? 'manifest') + '.json'
    return next()
  }
  if (!path.startsWith('/api/') && path !== '/live-trends.json') return next()
  const request = new Request(url, { method: incoming.method ?? 'GET' })
  try {
    let response: Response
    if (path === '/api/forecast') response = await forecast(request)
    else if (path === '/api/forecast-record') response = await forecastRecord(request)
    else if (path === '/api/google-trends') response = await googleTrends(request)
    else if (path === '/api/live-trends' || path === '/live-trends.json') response = await liveTrends(request)
    else if (path.startsWith('/api/tracked-trends/')) response = await handleTrackedTrendRequest(request)
    else response = Response.json({ error: 'Not found' }, { status: 404 })
    outgoing.statusCode = response.status
    response.headers.forEach((value, key) => outgoing.setHeader(key, value))
    outgoing.end(Buffer.from(await response.arrayBuffer()))
  } catch (error) {
    next(error)
  }
}

function localApi(mode: string): Plugin {
  const environment = loadEnv(mode, process.cwd(), ['OPENAI_API_KEY', 'NAVER_CLIENT_ID', 'NAVER_CLIENT_SECRET'])
  for (const key of ['OPENAI_API_KEY', 'NAVER_CLIENT_ID', 'NAVER_CLIENT_SECRET']) {
    if (environment[key] && !process.env[key]) process.env[key] = environment[key]
  }
  return {
    name: 'first-peng-local-api',
    configureServer(server) { server.middlewares.use(serveApi) },
    configurePreviewServer(server) { server.middlewares.use(serveApi) },
  }
}

export default defineConfig(({ command, mode }) => ({
  plugins: [react(), ...(command === 'serve' ? [localApi(mode)] : [])],
}))
