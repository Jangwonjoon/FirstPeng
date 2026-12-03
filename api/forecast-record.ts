import { getStoredForecastRecord } from '../server/forecast-history.js'

export async function GET(request: Request) {
  if (request.method !== 'GET') return Response.json({ error: 'Method not allowed' }, { status: 405, headers: { Allow: 'GET' } })
  const params = new URL(request.url).searchParams
  const id = params.get('id') ?? ''
  if (params.size !== 1 || !/^web-[a-f0-9]{16}$/.test(id)) {
    return Response.json({ error: 'Invalid forecast id' }, { status: 400 })
  }
  const record = await getStoredForecastRecord(id)
  if (!record) return Response.json({ error: 'Forecast record not found' }, { status: 404 })
  return Response.json(record, { headers: {
    'Cache-Control': 'public, max-age=0, must-revalidate', 'Vercel-CDN-Cache-Control': 'public, s-maxage=900',
  } })
}
