import {
  collectForecast, isRuntimeForecastUsable, unavailableForecast, type RuntimeForecastSnapshot,
} from '../server/forecast.js'
import { createPublicFeed } from '../server/public-feed.js'

const serveForecast = createPublicFeed<RuntimeForecastSnapshot>({
  sharedKey: 'forecast-snapshot-v2',
  load: collectForecast,
  unavailableRefreshSeconds: 180,
  unavailable: unavailableForecast,
  isUsable: isRuntimeForecastUsable,
  asStale: (snapshot) => ({ ...snapshot, stale: true }),
})

export const getForecastSnapshot = serveForecast.getSnapshot

export async function GET(request: Request) {
  const response = await serveForecast(request)
  const cache = response.headers.get('Vercel-CDN-Cache-Control')
  if (cache) response.headers.set('Vercel-CDN-Cache-Control', cache + ', stale-while-revalidate=60')
  return response
}
